"""Agent profile: history, check-ins, hold outcomes, reliability, queue load, drivers, peers."""
from __future__ import annotations

from datetime import timedelta

import numpy as np
import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import context
from .forecast import explain, network_forecast
from .models import Agent, Alert, AlertEvent, Event


def _reliability(ev: pd.DataFrame, days: int) -> dict:
    holds = ev[ev["type"].isin(["hold_completed", "hold_failed"])]
    cks = ev[ev["type"].isin(["checkin_cash", "checkin_no_cash"])]
    ok = (holds["type"] == "hold_completed")
    # check-in honesty: a "cash" check-in followed by a completed hold within 3 hours
    honest, cash_cks = 0, cks[cks["type"] == "checkin_cash"]
    hold_t = holds["ts"].to_numpy()
    hold_ok = ok.to_numpy()
    for t in cash_cks["ts"].to_numpy():
        m = (hold_t > t) & (hold_t <= t + np.timedelta64(3, "h"))
        if m.any():
            honest += int(hold_ok[m][0])
    with_follow = sum(1 for t in cash_cks["ts"].to_numpy()
                      if ((hold_t > t) & (hold_t <= t + np.timedelta64(3, "h"))).any())
    return {"holds": int(len(holds)), "hold_success": float(ok.mean()) if len(holds) else None,
            "checkins": int(len(cks)), "checkins_per_day": len(cks) / days,
            "checkin_cash_share": float((cks["type"] == "checkin_cash").mean()) if len(cks) else None,
            "checkin_confirmed": honest / with_follow if with_follow else None}


def agent_profile(db: Session, tenant_id: str, agent_id: str, amount: int, days: int = 30) -> dict | None:
    a = db.execute(select(Agent).where(Agent.tenant_id == tenant_id, Agent.id == agent_id)).scalar_one_or_none()
    if not a:
        return None
    now = context.as_of(db, tenant_id)
    start = now - timedelta(days=days)
    rows = db.execute(select(Event.ts, Event.type, Event.amount, Event.customer_hash)
                      .where(Event.agent_id == agent_id, Event.ts > now - timedelta(days=90), Event.ts <= now)
                      .order_by(Event.ts)).all()
    ev = pd.DataFrame(rows, columns=["ts", "type", "amount", "customer_hash"])
    ev["ts"] = pd.to_datetime(ev["ts"])
    win = ev[ev["ts"] > start]

    daily = []
    if len(ev):
        e = ev[ev["ts"] > now - timedelta(days=90)].copy()
        e["date"] = e["ts"].dt.date.astype(str)
        g = e.groupby(["date", "type"]).size().unstack(fill_value=0)
        for col in ("hold_completed", "hold_failed", "checkin_cash", "checkin_no_cash"):
            if col not in g:
                g[col] = 0
        daily = [{"date": d, "completed": int(r.hold_completed), "failed": int(r.hold_failed),
                  "checkin_cash": int(r.checkin_cash), "checkin_no_cash": int(r.checkin_no_cash)} for d, r in g.iterrows()]

    holds = win[win["type"].isin(["hold_completed", "hold_failed"])].copy()
    queue = []
    if len(holds):
        holds["hour"] = holds["ts"].dt.hour
        holds["ok"] = holds["type"] == "hold_completed"
        hq = holds.groupby("hour").agg(n=("ok", "size"), ok=("ok", "mean"))
        queue = [{"hour": int(h), "per_day": round(float(r.n) / days, 2), "success": round(float(r.ok), 4)}
                 for h, r in hq.iterrows()]
    by_amount = []
    if len(holds):
        ga = holds.groupby("amount")["ok"].agg(["size", "mean"])
        by_amount = [{"amount": int(k), "holds": int(r["size"]), "success": round(float(r["mean"]), 4)} for k, r in ga.iterrows()]

    # peers: reliability for every agent in the same city over the same window
    peer_rows = db.execute(select(Event.agent_id, Event.type, Agent.area)
                           .join(Agent, Agent.id == Event.agent_id)
                           .where(Agent.tenant_id == tenant_id, Agent.city == a.city, Event.ts > start,
                                  Event.ts <= now)).all()
    pr = pd.DataFrame(peer_rows, columns=["agent_id", "type", "area"])
    pr["hold"] = pr["type"].isin(["hold_completed", "hold_failed"])
    pr["ok"] = pr["type"] == "hold_completed"
    pr["ck"] = ~pr["hold"]
    agg = pr.groupby(["agent_id", "area"]).agg(holds=("hold", "sum"), ok=("ok", "sum"), cks=("ck", "sum")).reset_index()
    agg["success"] = agg["ok"] / agg["holds"].clip(lower=1)
    agg["checkins_per_day"] = agg["cks"] / days
    fc = {x["id"]: x for x in network_forecast(db, tenant_id)["agents"]}
    agg["p_now"] = agg["agent_id"].map(lambda i: fc[i]["p"]["1h"][str(amount)] if i in fc else np.nan)

    def stats(df):
        return {"agents": int(len(df)), "success": float(df["success"].median()) if len(df) else None,
                "checkins_per_day": float(df["checkins_per_day"].median()) if len(df) else None,
                "holds_per_day": float((df["holds"] / days).median()) if len(df) else None,
                "p_now": float(df["p_now"].median()) if df["p_now"].notna().any() else None}

    me = agg[agg["agent_id"] == agent_id]
    rank = None
    if len(me):
        rank = int((agg["success"] > float(me["success"].iloc[0])).sum()) + 1
    peers = {
        "agent": stats(me), "area": stats(agg[agg["area"] == a.area]), "city": stats(agg),
        "rank_in_city": rank, "city_agents": int(len(agg)),
        "area_agents": [{"id": r.agent_id, "success": round(float(r.success), 4), "holds": int(r.holds),
                         "p_now": None if np.isnan(r.p_now) else round(float(r.p_now), 4)}
                        for r in agg[agg["area"] == a.area].itertuples()],
    }

    alerts = db.execute(select(Alert).where(Alert.agent_id == agent_id).order_by(Alert.ts.desc()).limit(10)).scalars().all()
    recent = ev.sort_values("ts", ascending=False).head(40)
    return {
        "agent": {"id": a.id, "name": a.name, "area": a.area, "city": a.city, "lat": a.lat, "lng": a.lng,
                  "float_band": a.float_band, "status": a.status},
        "as_of": now.isoformat(timespec="minutes"),
        "forecast": explain(db, tenant_id, agent_id, amount) if a.status == "live" else [],
        "forecast_all": fc.get(agent_id, {}).get("p"),
        "reliability": _reliability(win, days), "window_days": days,
        "daily": daily, "queue": queue, "by_amount": by_amount, "peers": peers,
        "recent_events": [{"ts": r.ts.isoformat(timespec="minutes"), "type": r.type,
                           "amount": None if pd.isna(r.amount) else int(r.amount),
                           "customer_hash": r.customer_hash} for r in recent.itertuples()],
        "alerts": [{"id": x.id, "ts": x.ts.isoformat(timespec="minutes"), "severity": x.severity, "status": x.status,
                    "suggested_action": x.suggested_action, "reason": x.reason} for x in alerts],
    }
