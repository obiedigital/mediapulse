"""Seed the demo tenant: 150 agents in Gaborone and Francistown, 90 days of events.

    python -m rekwano.seed                 # as of today 10:00 (CAT)
    python -m rekwano.seed --as-of 2026-11-27T10:00 --days 90

Everything generated here is DEMO DATA and is labelled as such throughout the portal.

How the demo world runs:
* Days 1-60 ("rule era"): customers go to the agent with the newest "cash" check-in nearby.
* Model runs v1.0 (day 46) and v1.1 (day 61) are trained on the logged holds with a time split.
* Days 61-90 ("engine era"): requests are routed to the engine's top pick (v1.1). The rule's pick
  is kept as a counterfactual, and both outcomes share one random draw, so the comparison is
  like-for-like. Counterfactual outcomes are Simulated and labelled that way.
* v1.2 is retrained on everything up to yesterday and becomes the deployed model.
"""
from __future__ import annotations

import argparse
import hashlib
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta

import numpy as np
import pandas as pd
from sqlalchemy import delete, insert
from sqlalchemy.orm import Session

from . import engine as eng
from .db import SessionLocal, init_db
from .features import FEATURES, FeatureBuilder, baseline_prediction
from .models import utcnow
from .models import (
    AccessLog, Agent, Alert, AlertEvent, ApiKey, BacktestRow, DataSource, Event, Meta, ModelRun,
    Outcome, Prediction, Request, SavedView, Tenant, User,
)
from .world import (
    AMOUNTS, CITIES, CLOSE_HOUR, FLOAT_BANDS, OPEN_HOUR, SHOP_TYPES, SimAgent, is_payday_window,
    true_p,
)

TENANT_ID = "demo-bw"
TENANT_NAME = "Demo network · Botswana"
HASH_SALT = "demo-salt-not-for-production"

PERSONAS = [
    ("u-ops", "Ops lead (demo)", "ops.lead@demo.rekwano.invalid", "ops_lead", None),
    ("u-data", "Data team (demo)", "data.team@demo.rekwano.invalid", "data_team", None),
    ("u-gab", "Area manager, Gaborone (demo)", "am.gaborone@demo.rekwano.invalid", "area_manager", "Gaborone"),
    ("u-fra", "Area manager, Francistown (demo)", "am.francistown@demo.rekwano.invalid", "area_manager", "Francistown"),
    ("u-admin", "reKwano admin (demo)", "admin@demo.rekwano.invalid", "admin", None),
]

HOUR_WEIGHTS = np.array([3, 4, 5, 6, 6, 9, 9, 6, 5, 6, 8, 9, 7], dtype=float)  # 07:00..19:00


def hash_customer(raw: str) -> str:
    return hashlib.sha256((HASH_SALT + raw).encode()).hexdigest()[:16]


def default_as_of() -> datetime:
    return datetime.now().replace(hour=10, minute=0, second=0, microsecond=0)


def make_agents(rng: np.random.Generator) -> list[SimAgent]:
    agents: list[SimAgent] = []
    for city, spec in CITIES.items():
        areas = list(spec["areas"].items())
        code = city[:3].upper()
        weights = rng.uniform(0.6, 1.6, len(areas))
        counts = np.maximum(2, np.round(weights / weights.sum() * spec["n_agents"])).astype(int)
        while counts.sum() > spec["n_agents"]:
            counts[np.argmax(counts)] -= 1
        while counts.sum() < spec["n_agents"]:
            counts[np.argmin(counts)] += 1
        n = 0
        for (area, (lat, lng)), k in zip(areas, counts):
            for j in range(k):
                n += 1
                band = rng.choice(FLOAT_BANDS, p=[0.35, 0.45, 0.20])
                agents.append(SimAgent(
                    id=f"AG-{code}-{n:03d}",
                    name=f"{area} {SHOP_TYPES[int(rng.integers(len(SHOP_TYPES)))]} {j + 1}",
                    city=city, area=area,
                    lat=round(lat + rng.normal(0, 0.0045), 6), lng=round(lng + rng.normal(0, 0.0045), 6),
                    float_band=str(band),
                    base_logit=float(rng.normal(2.2, 0.8) + {"low": -0.2, "mid": 0.1, "high": 0.4}[band]),
                    checkin_rate=float(rng.uniform(0.4, 3.2)),
                ))
    return agents


def reset_tenant(db: Session, tenant_id: str) -> None:
    agent_ids = [a for (a,) in db.query(Agent.id).filter(Agent.tenant_id == tenant_id)]
    run_ids = [r for (r,) in db.query(ModelRun.id).filter(ModelRun.tenant_id == tenant_id)]
    alert_ids = [a for (a,) in db.query(Alert.id).filter(Alert.tenant_id == tenant_id)]
    pred_ids = db.query(Prediction.id).filter(Prediction.tenant_id == tenant_id)
    db.execute(delete(Outcome).where(Outcome.prediction_id.in_(pred_ids.scalar_subquery())))
    db.execute(delete(Prediction).where(Prediction.tenant_id == tenant_id))
    if alert_ids:
        db.execute(delete(AlertEvent).where(AlertEvent.alert_id.in_(alert_ids)))
    db.execute(delete(Alert).where(Alert.tenant_id == tenant_id))
    if run_ids:
        db.execute(delete(BacktestRow).where(BacktestRow.run_id.in_(run_ids)))
    db.execute(delete(ModelRun).where(ModelRun.tenant_id == tenant_id))
    if agent_ids:
        db.execute(delete(Event).where(Event.agent_id.in_(agent_ids)))
    db.execute(delete(Request).where(Request.tenant_id == tenant_id))
    db.execute(delete(Agent).where(Agent.tenant_id == tenant_id))
    for tbl in (User, ApiKey, DataSource, SavedView, Meta):
        db.execute(delete(tbl).where(tbl.tenant_id == tenant_id))
    db.execute(delete(AccessLog).where(AccessLog.tenant_id == tenant_id))
    db.execute(delete(Tenant).where(Tenant.id == tenant_id))
    db.commit()


def _bulk(db: Session, model, rows: list[dict], chunk: int = 5000) -> None:
    for i in range(0, len(rows), chunk):
        db.execute(insert(model), rows[i:i + chunk])


def _store_run(db: Session, model: eng.TrainedModel, version: str, ts: datetime, test: pd.DataFrame,
               notes: str, deployed: bool) -> ModelRun:
    res = eng.evaluate(model, test[FEATURES], test["y"].to_numpy())
    run = ModelRun(
        tenant_id=TENANT_ID, ts=ts, version=version, accuracy=res["accuracy"],
        baseline_accuracy=res["baseline_accuracy"], n_test=res["n_test"], notes=notes,
        source="simulated", kind="training", deployed=deployed,
        meta_json={"brier": res["brier"], "train_rows": model.train_rows,
                   "test_from": test["ts"].min().isoformat(), "test_to": test["ts"].max().isoformat(),
                   "reference": model.reference},
    )
    db.add(run)
    db.flush()
    _bulk(db, BacktestRow, [
        {"run_id": run.id, "ts": t.to_pydatetime(), "agent_id": a, "amount": int(m), "y": int(y),
         "p_engine": float(p), "p_baseline": float(b)}
        for t, a, m, y, p, b in zip(test["ts"], test["agent_id"], test["amount"], test["y"],
                                    res["p"], res["baseline"])
    ])
    return run


def _time_split_train(rows: pd.DataFrame, version: str) -> tuple[eng.TrainedModel, pd.DataFrame]:
    rows = rows.sort_values("ts").reset_index(drop=True)
    cut = int(len(rows) * 0.8)
    model = eng.train(rows.iloc[:cut][FEATURES], rows.iloc[:cut]["y"].to_numpy(), version)
    return model, rows.iloc[cut:]


def seed(as_of: datetime | None = None, days: int = 90, seed_value: int = 20261204,
         verbose: bool = True) -> dict:
    t0 = time.time()
    as_of = as_of or default_as_of()
    rng = np.random.default_rng(seed_value)
    log = print if verbose else (lambda *a, **k: None)

    init_db()
    db = SessionLocal()
    reset_tenant(db, TENANT_ID)

    start = (as_of - timedelta(days=days - 1)).replace(hour=0, minute=0, second=0, microsecond=0)
    engine_day = days * 2 // 3  # with 90 days: engine routing starts on day 61
    first_model_day = days // 2  # with 90 days: v1.0 is trained on day 46
    engine_start = start + timedelta(days=engine_day)
    agents = make_agents(rng)
    by_id = {a.id: a for a in agents}
    status = {a.id: "live" for a in agents}
    for aid in rng.choice([a.id for a in agents], 4, replace=False):
        status[str(aid)] = "paused"
    status[agents[-7].id] = "offboarded"

    # ---------------- tenant, users, agents ----------------
    db.add(Tenant(id=TENANT_ID, name=TENANT_NAME, country="BW", is_demo=True, retention_days=365))
    db.flush()
    for uid, name, email, role, city in PERSONAS:
        db.add(User(id=uid, tenant_id=TENANT_ID, name=name, email=email, role=role, scope_city=city))
    _bulk(db, Agent, [{"id": a.id, "tenant_id": TENANT_ID, "name": a.name, "area": a.area, "city": a.city,
                       "lat": a.lat, "lng": a.lng, "float_band": a.float_band, "status": status[a.id]}
                      for a in agents])

    # ---------------- day effects ----------------
    n_days = days
    day_eff = {}
    for a in agents:
        e, arr = 0.0, []
        for _ in range(n_days):
            e = 0.5 * e + rng.normal(0, 0.55)
            arr.append(e)
        day_eff[a.id] = arr

    # ---------------- timeline: check-ins and requests ----------------
    customers = {c: [hash_customer(f"{c}-{i}") for i in range(n)]
                 for c, n in (("Gaborone", 5200), ("Francistown", 3200))}
    cust_w = {c: (lambda w: w / w.sum())(1 / np.arange(1, len(v) + 1) ** 0.6) for c, v in customers.items()}
    city_agents = {c: [a for a in agents if a.city == c] for c in CITIES}
    city_xy = {c: np.array([[a.lat, a.lng] for a in v]) for c, v in city_agents.items()}

    timeline: list[tuple[datetime, int, tuple]] = []
    for d in range(n_days):
        day = start + timedelta(days=d)
        for a in agents:
            if status[a.id] == "offboarded" and d > n_days - 20:
                continue
            for _ in range(rng.poisson(a.checkin_rate)):
                ts = day + timedelta(hours=OPEN_HOUR, minutes=int(rng.integers(0, (CLOSE_HOUR - OPEN_HOUR) * 60)))
                timeline.append((ts, 0, ("checkin", a.id)))
        mult = (1.4 if is_payday_window(day) else 1.0) * (0.8 if day.weekday() >= 5 else 1.0)
        for city, spec in CITIES.items():
            n_req = rng.poisson(spec["n_agents"] * 5 * mult)
            areas = list(spec["areas"].items())
            hours = rng.choice(np.arange(OPEN_HOUR, CLOSE_HOUR), n_req, p=HOUR_WEIGHTS / HOUR_WEIGHTS.sum())
            amt_p = [0.25, 0.33, 0.27, 0.15] if is_payday_window(day) else [0.36, 0.36, 0.19, 0.09]
            for h in hours:
                area, (lat, lng) = areas[int(rng.integers(len(areas)))]
                ts = day + timedelta(hours=int(h), minutes=int(rng.integers(0, 60)), seconds=int(rng.integers(1, 59)))
                timeline.append((ts, 1, ("request", city, area, lat + rng.normal(0, 0.006), lng + rng.normal(0, 0.006),
                                         int(rng.choice(AMOUNTS, p=amt_p)),
                                         customers[city][int(rng.choice(len(customers[city]), p=cust_w[city]))])))
    timeline = [t for t in timeline if t[0] <= as_of]
    timeline.sort(key=lambda t: (t[0], t[1]))
    log(f"timeline: {len(timeline):,} items ({time.time() - t0:.1f}s)")

    builder = FeatureBuilder({a.id: a.float_band for a in agents})
    completed: dict[str, deque] = defaultdict(deque)
    events: list[dict] = []
    requests: list[dict] = []
    preds: list[dict] = []
    train_rows: list[dict] = []
    models: dict[str, eng.TrainedModel] = {}
    model_v11 = None
    req_id = 0

    def queue_load(aid: str, ts: datetime) -> int:
        q = completed[aid]
        while q and (ts - q[0]).total_seconds() > 3 * 3600:
            q.popleft()
        return len(q)

    def tp(aid: str, ts: datetime, amount: int) -> float:
        a = by_id[aid]
        return true_p(a, ts, amount, day_eff[aid][(ts - start).days], queue_load(aid, ts))

    for ts, _, item in timeline:
        if item[0] == "checkin":
            aid = item[1]
            has_cash = rng.random() < tp(aid, ts, 200)
            if rng.random() < 0.08:
                has_cash = not has_cash  # reporting noise
            typ = "checkin_cash" if has_cash else "checkin_no_cash"
            events.append({"agent_id": aid, "ts": ts, "type": typ, "amount": None, "customer_hash": None, "request_id": None})
            builder.add(aid, ts, typ)
            continue

        if model_v11 is None and ts >= engine_start:
            df = pd.DataFrame(train_rows)
            m10, test10 = _time_split_train(df[df["ts"] < start + timedelta(days=first_model_day)], "v1.0")
            run = _store_run(db, m10, "v1.0", start + timedelta(days=first_model_day, hours=6), test10,
                             f"First engine trained on {first_model_day} days of logged holds (rule era).", False)
            m11, test11 = _time_split_train(df, "v1.1")
            _store_run(db, m11, "v1.1", engine_start + timedelta(hours=6), test11,
                       f"Retrained on {engine_day} days. Deployed for live routing from day {engine_day + 1}.", False)
            models.update({"v1.0": m10, "v1.1": m11})
            model_v11 = m11
            log(f"trained v1.0 (acc {run.accuracy:.3f}) and v1.1 at {ts:%Y-%m-%d} ({time.time() - t0:.1f}s)")

        _, city, area, lat, lng, amount, cust = item
        live_idx = [i for i, a in enumerate(city_agents[city]) if status[a.id] == "live"]
        dists = np.hypot(city_xy[city][live_idx, 0] - lat, (city_xy[city][live_idx, 1] - lng) * 0.92)
        cand = [city_agents[city][live_idx[i]] for i in np.argsort(dists)[:6]]
        feats = [builder.row(a.id, ts, amount) for a in cand]

        # rule: newest "cash" check-in among nearby agents, else the nearest agent
        with_cash = [(f["hours_since_checkin"], i) for i, f in enumerate(feats) if f["last_checkin_status"] == 1]
        rule_i = min(with_cash)[1] if with_cash else 0
        u = rng.random()
        rule_ok = u < tp(cand[rule_i].id, ts, amount)

        req_id += 1
        rec = {"id": req_id, "tenant_id": TENANT_ID, "ts": ts, "city": city, "area": area, "amount": amount,
               "customer_hash": cust, "rule_agent_id": cand[rule_i].id, "rule_ok": bool(rule_ok), "source": "simulated",
               "engine_agent_id": None, "engine_p": None, "engine_ok": None}
        if model_v11 is not None:
            X = np.array([[f[k] for k in FEATURES] for f in feats], dtype=float)
            p = model_v11.predict_proba(X)
            eng_i = int(np.argmax(p - 0.002 * np.arange(len(p))))  # ties go to the nearer agent
            eng_ok = u < tp(cand[eng_i].id, ts, amount)
            rec.update(engine_agent_id=cand[eng_i].id, engine_p=float(p[eng_i]), engine_ok=bool(eng_ok),
                       routed_by="engine", routed_agent_id=cand[eng_i].id, routed_ok=bool(eng_ok))
            preds.append({"tenant_id": TENANT_ID, "ts": ts, "agent_id": cand[eng_i].id, "amount": amount,
                          "p_cash": float(p[eng_i]), "features_json": feats[eng_i], "model_version": "v1.1",
                          "request_id": req_id, "source": "simulated", "_ok": bool(eng_ok)})
            routed_i, ok = eng_i, eng_ok
        else:
            rec.update(routed_by="rule", routed_agent_id=cand[rule_i].id, routed_ok=bool(rule_ok))
            routed_i, ok = rule_i, rule_ok
        requests.append(rec)

        aid = cand[routed_i].id
        train_rows.append({**feats[routed_i], "y": int(ok), "ts": ts, "agent_id": aid})
        typ = "hold_completed" if ok else "hold_failed"
        events.append({"agent_id": aid, "ts": ts, "type": typ, "amount": amount, "customer_hash": cust, "request_id": req_id})
        builder.add(aid, ts, typ)
        if ok:
            completed[aid].append(ts)

    log(f"simulated {len(requests):,} requests, {len(events):,} events ({time.time() - t0:.1f}s)")

    # ---------------- retrain v1.2 on everything up to yesterday ----------------
    df = pd.DataFrame(train_rows)
    m12, test12 = _time_split_train(df[df["ts"] < as_of.replace(hour=0, minute=0)], "v1.2")
    _store_run(db, m12, "v1.2", as_of.replace(hour=6, minute=0), test12,
               f"Scheduled retrain on {days - 1} days, including engine-routed holds. Deployed.", True)
    models["v1.2"] = m12
    for v, m in models.items():
        eng.save_model(TENANT_ID, m)

    # ---------------- bulk insert logs ----------------
    _bulk(db, Event, events)
    _bulk(db, Request, requests)
    db.flush()
    pred_rows = [{k: v for k, v in p.items() if k != "_ok"} for p in preds]
    _bulk(db, Prediction, pred_rows)
    db.flush()
    id_by_req = dict(db.query(Prediction.request_id, Prediction.id).filter(Prediction.tenant_id == TENANT_ID).all())
    _bulk(db, Outcome, [{"prediction_id": id_by_req[p["request_id"]], "success": p["_ok"],
                         "ts": p["ts"] + timedelta(minutes=int(10 + (p["request_id"] % 20)))} for p in preds])

    # ---------------- meta, data sources ----------------
    for k, v in {"as_of": as_of.isoformat(timespec="minutes"), "deployed_model": "v1.2",
                 "seeded_at": utcnow().isoformat(timespec="seconds"),
                 "engine_era_start": engine_start.isoformat(timespec="minutes"),
                 "data_start": start.isoformat(timespec="minutes")}.items():
        db.add(Meta(tenant_id=TENANT_ID, key=k, value=v))
    db.add(DataSource(tenant_id=TENANT_ID, name="Demo seed (synthetic)", kind="seed", status="active",
                      last_sync_at=utcnow(), rows=len(events),
                      notes="Generated by rekwano.seed. DEMO DATA, not Orange Money data."))
    db.add(DataSource(tenant_id=TENANT_ID, name="Agent check-in and hold events API", kind="api_push",
                      status="awaiting_dsa", rows=0,
                      notes="Disabled until a data-sharing agreement is recorded for a production tenant."))
    db.add(DataSource(tenant_id=TENANT_ID, name="Backtest CSV import", kind="csv", status="active", rows=0,
                      notes="Upload rekwano_backtest.py output on the Model performance page."))
    db.commit()

    # ---------------- alerts: history with audit trail, then today's open alerts ----------------
    from .alerts import generate_alerts, seed_alert_history

    seed_alert_history(db, TENANT_ID, builder, m12, as_of, rng)
    n_open = len(generate_alerts(db, TENANT_ID, as_of=as_of, actor="system"))
    db.commit()
    db.close()
    summary = {"agents": len(agents), "events": len(events), "requests": len(requests),
               "predictions": len(preds), "open_alerts": n_open, "seconds": round(time.time() - t0, 1)}
    log(f"done: {summary}")
    return summary


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--as-of", help="demo clock, e.g. 2026-11-27T10:00 (default: today 10:00)")
    ap.add_argument("--days", type=int, default=90)
    ap.add_argument("--seed", type=int, default=20261204)
    args = ap.parse_args()
    seed(datetime.fromisoformat(args.as_of) if args.as_of else None, args.days, args.seed)


if __name__ == "__main__":
    main()
