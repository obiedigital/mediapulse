"""reKwano backtest: gradient-boosted classifier vs the "last check-in" rule, time-split.

Reads an event log, builds point-in-time features with the same code the API uses, trains on
the earlier part of the timeline, tests on the later part, and writes a CSV that the portal's
Model performance page imports (Model performance > Upload backtest CSV).

Input
    --events  CSV with columns: agent_id, ts, type, amount
              type in {checkin_cash, checkin_no_cash, hold_completed, hold_failed}
    --agents  CSV with columns: id (or agent_id), float_band (low|mid|high)
    or --from-db to read the portal database (DATABASE_URL), e.g. the seeded demo tenant.

Output
    --out     CSV with columns: ts, agent_id, amount, y, p_engine, p_baseline

Example
    python rekwano_backtest.py --from-db --tenant demo-bw --out backtest.csv
    python rekwano_backtest.py --events app_events.csv --agents agents.csv --test-frac 0.25 --out backtest.csv

Upload a file built from real app logs with source "measured". Anything built from the demo
database is simulated and must be uploaded as "simulated".
"""
from __future__ import annotations

import argparse
import sys

import numpy as np
import pandas as pd

from rekwano import engine as eng
from rekwano.features import FEATURES, FeatureBuilder


def build_rows(events: pd.DataFrame, bands: dict[str, str]) -> pd.DataFrame:
    events = events.sort_values("ts")
    fb = FeatureBuilder(bands)
    out = []
    for aid, ts, typ, amount in events[["agent_id", "ts", "type", "amount"]].itertuples(index=False):
        if aid not in bands:
            continue
        if typ in ("hold_completed", "hold_failed") and not pd.isna(amount):
            out.append({**fb.row(aid, ts, int(amount)), "y": int(typ == "hold_completed"), "ts": ts, "agent_id": aid})
        fb.add(aid, ts.to_pydatetime() if hasattr(ts, "to_pydatetime") else ts, typ)
    return pd.DataFrame(out)


def load_from_db(tenant: str) -> tuple[pd.DataFrame, dict[str, str]]:
    from sqlalchemy import select

    from rekwano.db import SessionLocal
    from rekwano.models import Agent, Event

    with SessionLocal() as db:
        bands = dict(db.execute(select(Agent.id, Agent.float_band).where(Agent.tenant_id == tenant)).all())
        rows = db.execute(select(Event.agent_id, Event.ts, Event.type, Event.amount)
                          .join(Agent, Agent.id == Event.agent_id).where(Agent.tenant_id == tenant)).all()
    return pd.DataFrame(rows, columns=["agent_id", "ts", "type", "amount"]), bands


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--events")
    ap.add_argument("--agents")
    ap.add_argument("--from-db", action="store_true")
    ap.add_argument("--tenant", default="demo-bw")
    ap.add_argument("--test-frac", type=float, default=0.2)
    ap.add_argument("--out", default="backtest.csv")
    a = ap.parse_args(argv)

    if a.from_db:
        events, bands = load_from_db(a.tenant)
    elif a.events and a.agents:
        events = pd.read_csv(a.events)
        ag = pd.read_csv(a.agents)
        idcol = "id" if "id" in ag else "agent_id"
        bands = dict(zip(ag[idcol].astype(str), ag["float_band"].fillna("mid")))
        events["agent_id"] = events["agent_id"].astype(str)
    else:
        ap.error("give --events and --agents, or --from-db")
    events["ts"] = pd.to_datetime(events["ts"])

    rows = build_rows(events, bands).sort_values("ts").reset_index(drop=True)
    if len(rows) < 500:
        print(f"Only {len(rows)} hold events with an amount; need at least 500.", file=sys.stderr)
        return 1
    cut = int(len(rows) * (1 - a.test_frac))
    train, test = rows.iloc[:cut], rows.iloc[cut:]
    model = eng.train(train[FEATURES], train["y"].to_numpy(), "backtest")
    res = eng.evaluate(model, test[FEATURES], test["y"].to_numpy())

    out = pd.DataFrame({"ts": test["ts"].values, "agent_id": test["agent_id"].values,
                        "amount": test["amount"].astype(int).values, "y": test["y"].values,
                        "p_engine": np.round(res["p"], 5), "p_baseline": res["baseline"]})
    out.to_csv(a.out, index=False)
    print(f"train rows {len(train):,} (to {train['ts'].max():%Y-%m-%d %H:%M}), test rows {len(test):,}")
    print(f"engine accuracy   {res['accuracy']:.3f}")
    print(f"baseline accuracy {res['baseline_accuracy']:.3f}  (last check-in said cash)")
    print(f"engine Brier      {res['brier']:.3f}")
    print(f"wrote {a.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
