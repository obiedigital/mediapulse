"""Read models for the portal pages. Every KPI carries `kind` (observed | simulated | projected)
and `source` so the UI can label it, and a `drill` key pointing at the rows behind it."""
from __future__ import annotations

from datetime import datetime, timedelta

import numpy as np
import pandas as pd
from sqlalchemy import and_, case, func, select
from sqlalchemy.orm import Session

from . import context
from .engine import psi
from .features import FEATURES
from .forecast import area_rollup, network_forecast
from .models import Agent, Alert, BacktestRow, Event, ModelRun, Outcome, Prediction, Request

RANGES = {"24h": timedelta(hours=24), "7d": timedelta(days=7), "30d": timedelta(days=30), "90d": timedelta(days=90)}
AT_RISK = 0.45
MINUTES_PER_WASTED_TRIP = 25  # assumption, shown in the UI as Projected


def window(db: Session, tenant_id: str, rng: str) -> tuple[datetime, datetime]:
    end = context.as_of(db, tenant_id)
    return end - RANGES.get(rng, RANGES["7d"]), end


def _req_filter(tenant_id: str, city: str | None, start: datetime, end: datetime, amount: int | None = None):
    conds = [Request.tenant_id == tenant_id, Request.ts > start, Request.ts <= end]
    if city:
        conds.append(Request.city == city)
    if amount:
        conds.append(Request.amount == amount)
    return and_(*conds)


def _req_stats(db: Session, cond) -> dict:
    row = db.execute(select(
        func.count(Request.id),
        func.avg(case((Request.routed_ok, 1.0), else_=0.0)),
        func.sum(case((and_(Request.engine_ok.is_(True), Request.rule_ok.is_(False)), 1), else_=0)),
        func.sum(case((and_(Request.engine_ok.is_(False), Request.rule_ok.is_(True)), 1), else_=0)),
        func.sum(case((Request.engine_ok.is_not(None), 1), else_=0)),
    ).where(cond)).one()
    return {"requests": int(row[0] or 0), "success": float(row[1] or 0), "avoided": int(row[2] or 0),
            "reverse": int(row[3] or 0), "engine_requests": int(row[4] or 0)}


def _kpi(key, label, value, fmt, kind, source, drill, prev=None, note=""):
    return {"key": key, "label": label, "value": value, "format": fmt, "kind": kind, "source": source,
            "drill": drill, "prev": prev, "note": note}


def overview(db: Session, tenant_id: str, city: str | None, rng: str, amount: int, horizon: str = "4h") -> dict:
    start, end = window(db, tenant_id, rng)
    span = end - start
    cur = _req_stats(db, _req_filter(tenant_id, city, start, end))
    prev = _req_stats(db, _req_filter(tenant_id, city, start - span, start))

    fc = network_forecast(db, tenant_id)
    agents = [a for a in fc["agents"] if not city or a["city"] == city]
    q = select(func.count(Agent.id)).where(Agent.tenant_id == tenant_id, Agent.status == "live")
    if city:
        q = q.where(Agent.city == city)
    live = int(db.execute(q).scalar() or 0)
    at_risk = sum(1 for a in agents if a["p"][horizon][str(amount)] < AT_RISK)

    kpis = [
        _kpi("requests", "Cash-out requests", cur["requests"], "int", "observed",
             "Request log: every customer cash-out request in range", "requests", prev["requests"]),
        _kpi("success", "First-time success rate", cur["success"], "pct", "observed",
             "Share of requests where the first agent visited completed the hold", "requests_failed",
             prev["success"]),
        _kpi("avoided", "Failed cash-outs avoided", cur["avoided"], "int", "simulated",
             "Requests where the engine's pick paid out and the last check-in rule's pick would not",
             "avoided", prev["avoided"],
             note=f"Net of {cur['reverse']} requests where the rule would have done better."),
        _kpi("live", "Agents live", live, "int", "observed", "Agent registry, status = live", "agents_live"),
        _kpi("at_risk", f"Agents at risk ({horizon})", at_risk, "int", "projected",
             f"Agents with under {int(AT_RISK * 100)}% chance of holding P{amount} at {horizon}, from model {fc['model_version']}",
             "agents_at_risk"),
    ]

    # daily series
    day = func.date(Request.ts)
    rows = db.execute(select(
        day, func.count(Request.id), func.avg(case((Request.routed_ok, 1.0), else_=0.0)),
        func.sum(case((and_(Request.engine_ok.is_(True), Request.rule_ok.is_(False)), 1), else_=0)),
    ).where(_req_filter(tenant_id, city, start, end)).group_by(day).order_by(day)).all()
    series = [{"date": str(d), "requests": int(n), "success": round(float(s or 0), 4), "avoided": int(a or 0)}
              for d, n, s, a in rows]

    alerts_open = db.execute(select(func.count(Alert.id)).join(Agent, Agent.id == Alert.agent_id).where(
        Alert.tenant_id == tenant_id, Alert.status == "open", *( [Agent.city == city] if city else []))).scalar()

    return {
        "as_of": fc["as_of"], "range": {"key": rng, "start": start.isoformat(), "end": end.isoformat()},
        "model_version": fc["model_version"], "kpis": kpis, "series": series, "open_alerts": int(alerts_open or 0),
        "agents": [{k: a[k] for k in ("id", "name", "area", "city", "lat", "lng", "float_band")}
                   | {"p": a["p"][horizon][str(amount)], "p_all": a["p"]} for a in agents],
        "areas": area_rollup(agents, amount),
        "horizon": horizon, "horizons": fc["horizons"],
    }


# ---------------------------------------------------------------- drill-down ------------------
def drill(db: Session, tenant_id: str, metric: str, city: str | None, rng: str, amount: int,
          horizon: str = "4h", limit: int = 500, agent_id: str | None = None) -> dict:
    start, end = window(db, tenant_id, rng)
    names = dict(db.execute(select(Agent.id, Agent.name).where(Agent.tenant_id == tenant_id)).all())

    if metric in ("requests", "requests_failed", "avoided"):
        cond = _req_filter(tenant_id, city, start, end)
        if metric == "requests_failed":
            cond = and_(cond, Request.routed_ok.is_(False))
        if metric == "avoided":
            cond = and_(cond, Request.engine_ok.is_(True), Request.rule_ok.is_(False))
        if agent_id:
            cond = and_(cond, Request.routed_agent_id == agent_id)
        total = db.execute(select(func.count(Request.id)).where(cond)).scalar()
        rows = db.execute(select(Request).where(cond).order_by(Request.ts.desc()).limit(limit)).scalars().all()
        return {
            "title": {"requests": "Cash-out requests", "requests_failed": "Requests where the first agent had no cash",
                      "avoided": "Failed cash-outs avoided (simulated counterfactual)"}[metric],
            "kind": "simulated" if metric == "avoided" else "observed", "total": int(total or 0),
            "columns": ["ts", "city", "area", "amount", "customer_hash", "routed_by", "routed_agent", "routed_ok",
                        "engine_p", "rule_agent", "rule_ok"],
            "rows": [{"ts": r.ts.isoformat(timespec="minutes"), "city": r.city, "area": r.area, "amount": r.amount,
                      "customer_hash": r.customer_hash, "routed_by": r.routed_by,
                      "routed_agent": {"id": r.routed_agent_id, "name": names.get(r.routed_agent_id)},
                      "routed_ok": r.routed_ok, "engine_p": r.engine_p,
                      "rule_agent": {"id": r.rule_agent_id, "name": names.get(r.rule_agent_id)}, "rule_ok": r.rule_ok}
                     for r in rows],
        }

    if metric in ("agents_live", "agents_at_risk"):
        fc = {a["id"]: a for a in network_forecast(db, tenant_id)["agents"]}
        q = select(Agent).where(Agent.tenant_id == tenant_id)
        if city:
            q = q.where(Agent.city == city)
        agents = db.execute(q.order_by(Agent.city, Agent.area, Agent.name)).scalars().all()
        rows = []
        for a in agents:
            f = fc.get(a.id)
            p = f["p"][horizon][str(amount)] if f else None
            if metric == "agents_live" and a.status != "live":
                continue
            if metric == "agents_at_risk" and (p is None or p >= AT_RISK):
                continue
            rows.append({"agent": {"id": a.id, "name": a.name}, "city": a.city, "area": a.area,
                         "float_band": a.float_band, "status": a.status, "p": p,
                         "hours_since_checkin": f["hours_since_checkin"] if f else None,
                         "hold_rate_30d": f["hold_rate_30d"] if f else None})
        if metric == "agents_at_risk":
            rows.sort(key=lambda r: r["p"])
        return {"title": "Agents live" if metric == "agents_live" else f"Agents at risk for P{amount} at {horizon}",
                "kind": "observed" if metric == "agents_live" else "projected", "total": len(rows),
                "columns": ["agent", "city", "area", "float_band", "status", "p", "hours_since_checkin", "hold_rate_30d"],
                "rows": rows[:limit]}

    if metric == "events":
        cond = [Agent.tenant_id == tenant_id, Event.ts > start, Event.ts <= end]
        if city:
            cond.append(Agent.city == city)
        if agent_id:
            cond.append(Event.agent_id == agent_id)
        base = select(Event, Agent.name).join(Agent, Agent.id == Event.agent_id).where(*cond)
        total = db.execute(select(func.count()).select_from(base.subquery())).scalar()
        rows = db.execute(base.order_by(Event.ts.desc()).limit(limit)).all()
        return {"title": "Agent events", "kind": "observed", "total": int(total or 0),
                "columns": ["ts", "agent", "type", "amount", "customer_hash"],
                "rows": [{"ts": e.ts.isoformat(timespec="minutes"), "agent": {"id": e.agent_id, "name": n},
                          "type": e.type, "amount": e.amount, "customer_hash": e.customer_hash} for e, n in rows]}

    if metric.startswith("cohort_"):
        k = int(metric.split("_")[1])
        df = _failed_by_customer(db, tenant_id, city, start, end)
        sel = df[(df["failed"] >= k)] if k >= 4 else df[df["failed"] == k]
        return {"title": f"Customers with {k}{'+' if k >= 4 else ''} failed cash-outs", "kind": "observed",
                "total": len(sel), "columns": ["customer_hash", "failed", "requests", "last_failed"],
                "rows": sel.sort_values("failed", ascending=False).head(limit).to_dict("records")}

    raise KeyError(metric)


# ---------------------------------------------------------------- customer impact -------------
def _failed_by_customer(db, tenant_id, city, start, end) -> pd.DataFrame:
    rows = db.execute(select(Request.customer_hash, Request.routed_ok, Request.ts)
                      .where(_req_filter(tenant_id, city, start, end))).all()
    df = pd.DataFrame(rows, columns=["customer_hash", "ok", "ts"])
    if df.empty:
        return pd.DataFrame(columns=["customer_hash", "failed", "requests", "last_failed"])
    df["failed"] = (~df["ok"].astype(bool)).astype(int)
    g = df.groupby("customer_hash").agg(failed=("failed", "sum"), requests=("ok", "size")).reset_index()
    last = df[df["failed"] == 1].groupby("customer_hash")["ts"].max().astype(str)
    g["last_failed"] = g["customer_hash"].map(last).fillna("")
    return g[g["failed"] >= 2]


def impact(db: Session, tenant_id: str, city: str | None, rng: str) -> dict:
    start, end = window(db, tenant_id, rng)
    cond = and_(_req_filter(tenant_id, city, start, end), Request.engine_ok.is_not(None))
    rows = db.execute(select(Request.ts, Request.city, Request.area, Request.customer_hash, Request.engine_ok,
                             Request.rule_ok).where(cond)).all()
    df = pd.DataFrame(rows, columns=["ts", "city", "area", "cust", "eng", "rule"])
    n = len(df)
    if n:
        df["eng"], df["rule"] = df["eng"].astype(bool), df["rule"].astype(bool)
    avoided = int((df["eng"] & ~df["rule"]).sum()) if n else 0
    reverse = int((~df["eng"] & df["rule"]).sum()) if n else 0
    wasted_rule = int((~df["rule"]).sum()) if n else 0
    wasted_eng = int((~df["eng"]).sum()) if n else 0
    trips = wasted_rule - wasted_eng
    kpis = [
        _kpi("avoided", "Failed cash-outs avoided", avoided, "int", "simulated",
             "Engine-routed requests where the rule's pick would have had no cash", "avoided",
             note=f"Gross. {reverse} requests went the other way."),
        _kpi("trips", "Wasted trips avoided", trips, "int", "simulated",
             "Rule failures minus engine failures, same requests", "requests_failed"),
        _kpi("minutes", "Customer minutes saved", trips * MINUTES_PER_WASTED_TRIP, "int", "projected",
             f"Wasted trips avoided x {MINUTES_PER_WASTED_TRIP} min per trip (assumption, not measured)", "requests_failed"),
        _kpi("engine_rate", "Engine first-time success", float(df["eng"].mean()) if n else 0.0, "pct", "simulated",
             "Engine-routed requests that paid out", "requests"),
        _kpi("rule_rate", "Rule first-time success", float(df["rule"].mean()) if n else 0.0, "pct", "simulated",
             "Same requests, counterfactual last check-in rule", "requests"),
    ]
    series, areas = [], []
    if n:
        df["date"] = pd.to_datetime(df["ts"]).dt.date.astype(str)
        df["av"] = (df["eng"] & ~df["rule"]).astype(int)
        # note: pandas reserves the `engine` keyword in .agg(), so aggregate under other names
        g = df.groupby("date").agg(e=("eng", "mean"), r=("rule", "mean"), n=("eng", "size"), av=("av", "sum"))
        series = [{"date": d, "engine": round(float(r.e), 4), "rule": round(float(r.r), 4), "requests": int(r.n),
                   "avoided": int(r.av)} for d, r in g.iterrows()]
        a = df.groupby(["city", "area"]).agg(n=("eng", "size"), e=("eng", "mean"), r=("rule", "mean"), av=("av", "sum"))
        areas = [{"city": c, "area": ar, "requests": int(r.n), "engine": round(float(r.e), 4),
                  "rule": round(float(r.r), 4), "avoided": int(r.av)} for (c, ar), r in a.iterrows()]
        areas.sort(key=lambda r: -r["avoided"])

    obs = _failed_by_customer(db, tenant_id, city, start, end)
    cohorts = [{"key": f"cohort_{k}", "label": f"{k}{'+' if k == 4 else ''} failed cash-outs",
                "observed": int(((obs["failed"] >= 4) if k == 4 else (obs["failed"] == k)).sum())} for k in (2, 3, 4)]
    if n:
        rf = df.assign(f=(~df["rule"]).astype(int)).groupby("cust")["f"].sum()
        ef = df.assign(f=(~df["eng"]).astype(int)).groupby("cust")["f"].sum()
        for c, k in zip(cohorts, (2, 3, 4)):
            c["sim_rule"] = int(((rf >= 4) if k == 4 else (rf == k)).sum())
            c["sim_engine"] = int(((ef >= 4) if k == 4 else (ef == k)).sum())
    return {"range": {"key": rng, "start": start.isoformat(), "end": end.isoformat()}, "engine_requests": n,
            "kpis": kpis, "series": series, "areas": areas, "cohorts": cohorts,
            "assumptions": {"minutes_per_wasted_trip": MINUTES_PER_WASTED_TRIP}}


# ---------------------------------------------------------------- model performance -----------
def _prf(y: np.ndarray, pred: np.ndarray) -> dict:
    tp = int(((pred == 1) & (y == 1)).sum())
    fp = int(((pred == 1) & (y == 0)).sum())
    fn = int(((pred == 0) & (y == 1)).sum())
    tn = int(((pred == 0) & (y == 0)).sum())
    prec = tp / (tp + fp) if tp + fp else 0.0
    rec = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * prec * rec / (prec + rec) if prec + rec else 0.0
    # "No cash" is the class ops acts on, so report its precision/recall too.
    prec0 = tn / (tn + fn) if tn + fn else 0.0
    rec0 = tn / (tn + fp) if tn + fp else 0.0
    return {"accuracy": (tp + tn) / max(1, len(y)), "precision": prec, "recall": rec, "f1": f1,
            "precision_no_cash": prec0, "recall_no_cash": rec0, "confusion": {"tp": tp, "fp": fp, "fn": fn, "tn": tn}}


def run_summary(r: ModelRun) -> dict:
    return {"id": r.id, "ts": r.ts.isoformat(timespec="minutes"), "version": r.version, "accuracy": r.accuracy,
            "baseline_accuracy": r.baseline_accuracy, "n_test": r.n_test, "notes": r.notes, "source": r.source,
            "kind": r.kind, "deployed": r.deployed, "brier": (r.meta_json or {}).get("brier"),
            "test_from": (r.meta_json or {}).get("test_from"), "test_to": (r.meta_json or {}).get("test_to")}


def model_performance(db: Session, tenant_id: str, run_id: int | None = None) -> dict:
    runs = db.execute(select(ModelRun).where(ModelRun.tenant_id == tenant_id).order_by(ModelRun.ts)).scalars().all()
    if not runs:
        return {"runs": [], "run": None}
    run = next((r for r in runs if r.id == run_id), None) or next((r for r in runs if r.deployed), runs[-1])
    rows = db.execute(select(BacktestRow.ts, BacktestRow.y, BacktestRow.p_engine, BacktestRow.p_baseline)
                      .where(BacktestRow.run_id == run.id)).all()
    df = pd.DataFrame(rows, columns=["ts", "y", "p", "b"])
    detail: dict = {"summary": run_summary(run)}
    if not df.empty:
        y = df["y"].to_numpy(int)
        pe = (df["p"].to_numpy() >= 0.5).astype(int)
        pb = (df["b"].to_numpy() >= 0.5).astype(int)
        detail["engine"], detail["baseline"] = _prf(y, pe), _prf(y, pb)
        detail["engine"]["brier"] = float(np.mean((df["p"] - y) ** 2))
        detail["baseline"]["brier"] = float(np.mean((df["b"] - y) ** 2))
        df["date"] = pd.to_datetime(df["ts"]).dt.date
        df["ce"], df["cb"] = (pe == y).astype(float), (pb == y).astype(float)
        daily = df.groupby("date").agg(e=("ce", "mean"), b=("cb", "mean"), n=("y", "size"))
        roll = daily[["e", "b"]].rolling(3, min_periods=1).mean()
        detail["rolling"] = [{"date": str(d), "engine": round(float(r.e), 4), "baseline": round(float(r.b), 4),
                              "n": int(daily.loc[d, "n"])} for d, r in roll.iterrows()]
        bins = np.clip((df["p"] * 10).astype(int), 0, 9)
        cal = df.groupby(bins).agg(pred=("p", "mean"), obs=("y", "mean"), n=("y", "size"))
        detail["calibration"] = [{"bin": int(b), "predicted": round(float(r.pred), 4), "observed": round(float(r.obs), 4),
                                  "n": int(r.n)} for b, r in cal.iterrows()]
        detail["thresholds"] = []
        for t in np.round(np.arange(0.1, 0.91, 0.05), 2):
            m = _prf(y, (df["p"].to_numpy() >= t).astype(int))
            detail["thresholds"].append({"threshold": float(t), "precision": round(m["precision"], 4),
                                         "recall": round(m["recall"], 4),
                                         "precision_no_cash": round(m["precision_no_cash"], 4),
                                         "recall_no_cash": round(m["recall_no_cash"], 4)})
    return {"runs": [run_summary(r) for r in runs], "run": detail, "drift": drift(db, tenant_id, runs)}


SEASONAL = {"payday_window", "weekday", "hour"}


def drift(db: Session, tenant_id: str, runs: list[ModelRun]) -> dict:
    """Feature drift of the last 7 days of logged holds against the deployed model's training data.

    All routed holds are used (not only live predictions), so the comparison is not distorted by
    the engine routing to high-probability agents. Calendar features shift with the season and are
    reported as information, not as alerts.
    """
    deployed = next((r for r in runs if r.deployed), None)
    if not deployed or not (deployed.meta_json or {}).get("reference"):
        return {"features": [], "flags": []}
    ref = deployed.meta_json["reference"]
    end = context.as_of(db, tenant_id)
    start = end - timedelta(days=7)
    holds = db.execute(select(Event.agent_id, Event.ts, Event.amount).join(Agent, Agent.id == Event.agent_id)
                       .where(Agent.tenant_id == tenant_id, Event.ts > start, Event.ts <= end,
                              Event.type.in_(("hold_completed", "hold_failed")), Event.amount.is_not(None))).all()
    flags, feats = [], []
    if holds:
        fb = context.builder(db, tenant_id, end)
        X = fb.frame([(a, t, int(m)) for a, t, m in holds])
        for f in FEATURES:
            if f in ref:
                v = psi(ref[f], X[f].to_numpy(dtype=float))
                level = "alert" if v > 0.25 else "watch" if v > 0.1 else "ok"
                if f in SEASONAL and level != "ok":
                    level = "seasonal"
                feats.append({"feature": f, "psi": round(v, 4), "level": level})
                if level in ("alert", "watch"):
                    flags.append({"type": "feature_drift", "level": level,
                                  "message": f"{f}: PSI {v:.2f} over the last 7 days vs training data of {deployed.version}."})
                elif level == "seasonal":
                    flags.append({"type": "seasonal", "level": "info",
                                  "message": f"{f}: PSI {v:.2f}. Calendar shift (for example the payday window), expected."})
    rows = db.execute(select(Prediction.p_cash, Outcome.success).join(Outcome, Outcome.prediction_id == Prediction.id)
                      .where(Prediction.tenant_id == tenant_id, Prediction.ts > start)).all()
    if rows:
        live_brier = float(np.mean([(p - int(s)) ** 2 for p, s in rows]))
        ref_brier = (deployed.meta_json or {}).get("brier") or live_brier
        if live_brier > ref_brier + 0.03:
            flags.append({"type": "performance", "level": "watch",
                          "message": f"Live Brier score {live_brier:.3f} is worse than backtest {ref_brier:.3f}."})
    if not [f for f in flags if f["level"] in ("alert", "watch")]:
        flags.insert(0, {"type": "ok", "level": "ok", "message": "No feature drift above the watch threshold (PSI 0.1)."})
    flags.append({"type": "selection_bias", "level": "info",
                  "message": "Live predictions are logged for the routed agent only and over-represent high-probability "
                             "agents. Use the backtest for accuracy comparisons."})
    return {"features": feats, "flags": flags, "reference_version": deployed.version, "window_days": 7,
            "rows": len(holds)}
