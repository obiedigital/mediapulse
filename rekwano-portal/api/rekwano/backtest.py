"""Import a backtest CSV (the output of `rekwano_backtest.py`) as a model run.

Required columns (case-insensitive, common aliases accepted):
    ts          timestamp of the request or check
    y           1 if the agent had the cash (hold completed), else 0
    p_engine    engine probability of cash (0..1)
    p_baseline  baseline prediction: 0/1 from the last check-in rule, or a probability
Optional: agent_id, amount
"""
from __future__ import annotations

import io
from datetime import datetime

import numpy as np
import pandas as pd
from sqlalchemy import insert
from sqlalchemy.orm import Session

from .models import utcnow
from .models import BacktestRow, ModelRun

ALIASES = {
    "ts": ["ts", "timestamp", "time", "datetime", "date"],
    "y": ["y", "outcome", "success", "label", "had_cash", "actual"],
    "p_engine": ["p_engine", "p", "p_cash", "engine_p", "prob", "probability", "engine"],
    "p_baseline": ["p_baseline", "baseline", "baseline_pred", "rule", "last_checkin_pred", "rule_pred"],
    "agent_id": ["agent_id", "agent"],
    "amount": ["amount", "amt"],
}
MAX_ROWS = 500_000


class BacktestError(ValueError):
    pass


def parse_csv(raw: bytes) -> pd.DataFrame:
    try:
        df = pd.read_csv(io.BytesIO(raw))
    except Exception as e:  # noqa: BLE001
        raise BacktestError(f"Could not read CSV: {e}") from e
    cols = {c.strip().lower(): c for c in df.columns}
    out = pd.DataFrame()
    for key, names in ALIASES.items():
        src = next((cols[n] for n in names if n in cols), None)
        if src is None:
            if key in ("agent_id", "amount"):
                continue
            raise BacktestError(f"Missing column '{key}' (accepted names: {', '.join(names)}).")
        out[key] = df[src]
    if len(out) == 0:
        raise BacktestError("The CSV has no rows.")
    if len(out) > MAX_ROWS:
        raise BacktestError(f"Too many rows ({len(out):,}); the limit is {MAX_ROWS:,}.")
    out["ts"] = pd.to_datetime(out["ts"], errors="coerce", utc=True).dt.tz_localize(None)
    if out["ts"].isna().any():
        raise BacktestError(f"{int(out['ts'].isna().sum())} rows have an unreadable timestamp.")
    for k in ("y", "p_engine", "p_baseline"):
        out[k] = pd.to_numeric(out[k], errors="coerce")
        if out[k].isna().any():
            raise BacktestError(f"{int(out[k].isna().sum())} rows have a non-numeric '{k}'.")
    if not out["y"].isin([0, 1]).all():
        raise BacktestError("'y' must be 0 or 1.")
    for k in ("p_engine", "p_baseline"):
        if ((out[k] < 0) | (out[k] > 1)).any():
            raise BacktestError(f"'{k}' must be between 0 and 1.")
    if "amount" in out:
        out["amount"] = pd.to_numeric(out["amount"], errors="coerce")
    return out.sort_values("ts").reset_index(drop=True)


def import_backtest(db: Session, tenant_id: str, raw: bytes, version: str, source: str, notes: str,
                    actor: str) -> ModelRun:
    if source not in ("measured", "simulated"):
        raise BacktestError("source must be 'measured' or 'simulated'.")
    df = parse_csv(raw)
    y = df["y"].to_numpy(int)
    acc = float(np.mean((df["p_engine"].to_numpy() >= 0.5).astype(int) == y))
    base = float(np.mean((df["p_baseline"].to_numpy() >= 0.5).astype(int) == y))
    run = ModelRun(tenant_id=tenant_id, ts=utcnow(), version=version[:20] or "import",
                   accuracy=acc, baseline_accuracy=base, n_test=len(df), source=source, kind="import",
                   notes=(notes or "Imported backtest CSV.") + f" Uploaded by {actor}.",
                   meta_json={"brier": float(np.mean((df["p_engine"] - y) ** 2)),
                              "test_from": df["ts"].min().isoformat(), "test_to": df["ts"].max().isoformat()})
    db.add(run)
    db.flush()
    recs = [{"run_id": run.id, "ts": t.to_pydatetime(),
             "agent_id": (None if "agent_id" not in df or pd.isna(a) else str(a)),
             "amount": (None if "amount" not in df or pd.isna(m) else int(m)),
             "y": int(yy), "p_engine": float(p), "p_baseline": float(b)}
            for t, a, m, yy, p, b in zip(df["ts"], df.get("agent_id", [None] * len(df)),
                                         df.get("amount", [None] * len(df)), df["y"], df["p_engine"], df["p_baseline"])]
    for i in range(0, len(recs), 5000):
        db.execute(insert(BacktestRow), recs[i:i + 5000])
    db.flush()
    return run
