"""Retraining from the event log (the learning loop)."""
from __future__ import annotations

from datetime import datetime

import pandas as pd
from sqlalchemy import insert, select
from sqlalchemy.orm import Session

from . import context
from . import engine as eng
from .features import FEATURES, FeatureBuilder
from .models import utcnow
from .models import Agent, BacktestRow, Event, ModelRun


def training_frame(db: Session, tenant_id: str, until: datetime) -> pd.DataFrame:
    bands = dict(db.execute(select(Agent.id, Agent.float_band).where(Agent.tenant_id == tenant_id)).all())
    rows = db.execute(select(Event.agent_id, Event.ts, Event.type, Event.amount)
                      .join(Agent, Agent.id == Event.agent_id)
                      .where(Agent.tenant_id == tenant_id, Event.ts < until).order_by(Event.ts)).all()
    fb = FeatureBuilder(bands)
    out = []
    for aid, ts, typ, amount in rows:
        if typ in ("hold_completed", "hold_failed") and amount:
            out.append({**fb.row(aid, ts, int(amount)), "y": int(typ == "hold_completed"), "ts": ts, "agent_id": aid})
        fb.add(aid, ts, typ)
    return pd.DataFrame(out)


def next_version(db: Session, tenant_id: str) -> str:
    vs = db.execute(select(ModelRun.version).where(ModelRun.tenant_id == tenant_id, ModelRun.kind == "training")).scalars()
    best = (1, 0)
    for v in vs:
        try:
            major, minor = v.lstrip("v").split(".")[:2]
            best = max(best, (int(major), int(minor)))
        except ValueError:
            continue
    return f"v{best[0]}.{best[1] + 1}"


def retrain(db: Session, tenant_id: str, actor: str, deploy: bool = True, is_demo: bool = True) -> ModelRun:
    now = context.as_of(db, tenant_id)
    df = training_frame(db, tenant_id, now).sort_values("ts").reset_index(drop=True)
    if len(df) < 500:
        raise ValueError(f"Need at least 500 logged holds to retrain; found {len(df)}.")
    version = next_version(db, tenant_id)
    cut = int(len(df) * 0.8)
    model = eng.train(df.iloc[:cut][FEATURES], df.iloc[:cut]["y"].to_numpy(), version)
    test = df.iloc[cut:]
    res = eng.evaluate(model, test[FEATURES], test["y"].to_numpy())
    eng.save_model(tenant_id, model)
    if deploy:
        for r in db.execute(select(ModelRun).where(ModelRun.tenant_id == tenant_id, ModelRun.deployed)).scalars():
            r.deployed = False
        context.set_meta(db, tenant_id, "deployed_model", version)
    run = ModelRun(tenant_id=tenant_id, ts=utcnow(), version=version, accuracy=res["accuracy"],
                   baseline_accuracy=res["baseline_accuracy"], n_test=res["n_test"],
                   notes=f"Manual retrain by {actor} on {len(df):,} logged holds." + (" Deployed." if deploy else ""),
                   source="simulated" if is_demo else "measured", kind="training", deployed=deploy,
                   meta_json={"brier": res["brier"], "train_rows": model.train_rows,
                              "test_from": test["ts"].min().isoformat(), "test_to": test["ts"].max().isoformat(),
                              "reference": model.reference})
    db.add(run)
    db.flush()
    recs = [{"run_id": run.id, "ts": t.to_pydatetime(), "agent_id": a, "amount": int(m), "y": int(y),
             "p_engine": float(p), "p_baseline": float(b)}
            for t, a, m, y, p, b in zip(test["ts"], test["agent_id"], test["amount"], test["y"], res["p"], res["baseline"])]
    for i in range(0, len(recs), 5000):
        db.execute(insert(BacktestRow), recs[i:i + 5000])
    db.flush()
    context.clear_caches()
    return run
