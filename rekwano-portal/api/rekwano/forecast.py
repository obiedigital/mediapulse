"""Cash forecasts: probability that each agent holds P100/P200/P500/P1000 at +1h, +4h and close."""
from __future__ import annotations

import threading
from datetime import datetime, timedelta

import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import context
from .engine import tier
from .features import FEATURES
from .models import Agent
from .world import AMOUNTS, CLOSE_HOUR, is_payday_window

HORIZONS = ("1h", "4h", "eod")
_cache: dict[tuple, dict] = {}
_lock = threading.Lock()


def clear_cache() -> None:
    with _lock:
        _cache.clear()


def horizon_times(now: datetime) -> dict[str, datetime]:
    close = now.replace(hour=CLOSE_HOUR - 1, minute=30, second=0, microsecond=0)
    if now >= close:  # after close: forecast tomorrow's opening hours instead
        nxt = (now + timedelta(days=1)).replace(hour=8, minute=0)
        return {"1h": nxt, "4h": nxt + timedelta(hours=3), "eod": nxt.replace(hour=CLOSE_HOUR - 1, minute=30)}
    return {"1h": min(now + timedelta(hours=1), close), "4h": min(now + timedelta(hours=4), close), "eod": close}


def network_forecast(db: Session, tenant_id: str, payday: str = "auto") -> dict:
    """Forecast for every live agent in the tenant. Cached per data version and payday mode."""
    now = context.as_of(db, tenant_id)
    model = context.deployed_model(db, tenant_id)
    key = (tenant_id, now.isoformat(), context.data_version(db, tenant_id), model.version, payday)
    with _lock:
        if key in _cache:
            return _cache[key]

    agents = db.execute(select(Agent).where(Agent.tenant_id == tenant_id, Agent.status == "live")).scalars().all()
    fb = context.builder(db, tenant_id, now)
    times = horizon_times(now)
    queries = [(a.id, times[h], amt) for a in agents for h in HORIZONS for amt in AMOUNTS]
    X = fb.frame(queries)
    if payday in ("on", "off"):
        X["payday_window"] = 1.0 if payday == "on" else 0.0
    p = model.predict_proba(X)
    per = len(HORIZONS) * len(AMOUNTS)
    now_feats = fb.frame([(a.id, now, 200) for a in agents])

    out = []
    for i, a in enumerate(agents):
        block = p[i * per:(i + 1) * per].reshape(len(HORIZONS), len(AMOUNTS))
        f = now_feats.iloc[i]
        out.append({
            "id": a.id, "name": a.name, "area": a.area, "city": a.city, "lat": a.lat, "lng": a.lng,
            "float_band": a.float_band,
            "p": {h: {str(amt): round(float(block[hi, ai]), 4) for ai, amt in enumerate(AMOUNTS)}
                  for hi, h in enumerate(HORIZONS)},
            "hours_since_checkin": float(f["hours_since_checkin"]),
            "last_checkin_status": int(f["last_checkin_status"]),
            "hold_rate_30d": float(f["hold_rate_30d"]),
            "queue_load_3h": int(f["queue_load_3h"]),
        })
    result = {
        "as_of": now.isoformat(timespec="minutes"),
        "model_version": model.version,
        "horizons": {h: t.isoformat(timespec="minutes") for h, t in times.items()},
        "payday": {h: (payday == "on") if payday != "auto" else is_payday_window(t) for h, t in times.items()},
        "payday_mode": payday,
        "agents": out,
    }
    with _lock:
        if len(_cache) > 16:
            _cache.clear()
        _cache[key] = result
    return result


def agent_tier(entry: dict, amount: int, horizon: str = "1h") -> str:
    return tier(entry["p"][horizon][str(amount)])


def area_rollup(agents: list[dict], amount: int) -> list[dict]:
    """Per-area view: expected share of agents holding, and chance at least one does."""
    by: dict[tuple, list[dict]] = {}
    for a in agents:
        by.setdefault((a["city"], a["area"]), []).append(a)
    rows = []
    for (city, area), items in by.items():
        row = {"city": city, "area": area, "agents": len(items)}
        for h in HORIZONS:
            ps = np.array([x["p"][h][str(amount)] for x in items])
            row[h] = {"mean": round(float(ps.mean()), 4), "any": round(float(1 - np.prod(1 - ps)), 4),
                      "at_risk": int((ps < 0.45).sum())}
        rows.append(row)
    rows.sort(key=lambda r: r["4h"]["mean"])
    return rows


def explain(db: Session, tenant_id: str, agent_id: str, amount: int, payday: str = "auto") -> list[dict]:
    """Per-horizon calibrated probability plus driver contributions for one agent."""
    now = context.as_of(db, tenant_id)
    model = context.deployed_model(db, tenant_id)
    fb = context.builder(db, tenant_id, now)
    times = horizon_times(now)
    X = fb.frame([(agent_id, times[h], amount) for h in HORIZONS])
    if payday in ("on", "off"):
        X["payday_window"] = 1.0 if payday == "on" else 0.0
    p = model.predict_proba(X)
    contrib = model.contributions(X)
    out = []
    for i, h in enumerate(HORIZONS):
        out.append({"horizon": h, "at": times[h].isoformat(timespec="minutes"), "p": round(float(p[i]), 4),
                    "tier": tier(float(p[i])), "base": round(contrib[i].pop("_base"), 4),
                    "contributions": {k: round(v, 4) for k, v in contrib[i].items()},
                    "features": {k: float(X.iloc[i][k]) for k in FEATURES}})
    return out
