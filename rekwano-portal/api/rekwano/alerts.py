"""Alerts and actions: ranking agents likely to run low, suggesting an action, and an auditable
open -> actioned -> resolved workflow. Every status change writes an AlertEvent row."""
from __future__ import annotations

from datetime import datetime, timedelta

import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from .features import FeatureBuilder
from .models import utcnow
from .models import Agent, Alert, AlertEvent
from .world import km_between

STATUSES = ("open", "actioned", "resolved")
TRANSITIONS = {
    "open": {"actioned", "resolved"},
    "actioned": {"resolved", "open"},
    "resolved": {"open"},
}
ACTIONS = {
    "float_topup": "Float top-up",
    "rebalance": "Rebalance or redirect demand",
    "notify_agent": "Notify agent to check in",
}


class WorkflowError(ValueError):
    pass


def classify(p200_4h: float, p500_4h: float) -> str | None:
    """Severity from the 4-hour forecast. None means no alert."""
    if p200_4h < 0.30:
        return "critical"
    if p200_4h < 0.45:
        return "high"
    if p500_4h < 0.25 and p200_4h < 0.60:
        return "medium"
    return None


def suggest_action(agent: dict, neighbours: list[dict]) -> tuple[str, str]:
    """Pick one action. `agent`/`neighbours` are forecast entries (see forecast.network_forecast)."""
    hsc, st = agent["hours_since_checkin"], agent["last_checkin_status"]
    if st == -1 or hsc > 6:
        age = "no check-in in 72 hours" if st == -1 else f"last check-in {hsc:.0f} h ago"
        return "notify_agent", f"Ask the agent to confirm cash status ({age})."
    strong = [n for n in neighbours if n["p"]["4h"]["200"] >= 0.8]
    if strong:
        best = max(strong, key=lambda n: n["p"]["4h"]["200"] - 0.05 * n["_km"])
        return "rebalance", (f"Redirect demand to {best['name']} ({best['_km']:.1f} km, "
                             f"{best['p']['4h']['200'] * 100:.0f}% for P200 in 4 h) or rebalance float between them.")
    return "float_topup", (f"Arrange a float top-up before {'' if agent['float_band'] != 'low' else 'the '}"
                           f"next peak; float band is {agent['float_band']}.")


def build_candidates(forecast_agents: list[dict]) -> list[dict]:
    """Score every agent and attach severity, reason and action. Sorted by risk, highest first."""
    out = []
    for a in forecast_agents:
        p200, p500 = a["p"]["4h"]["200"], a["p"]["4h"]["500"]
        sev = classify(p200, p500)
        if not sev:
            continue
        neigh = []
        for b in forecast_agents:
            if b["id"] != a["id"] and b["city"] == a["city"]:
                km = km_between(a["lat"], a["lng"], b["lat"], b["lng"])
                if km <= 3.0:
                    neigh.append({**b, "_km": km})
        action, detail = suggest_action(a, neigh)
        reasons = [f"P200 in 4 h: {p200 * 100:.0f}%", f"P500 in 4 h: {p500 * 100:.0f}%"]
        if a["queue_load_3h"] >= 3:
            reasons.append(f"{a['queue_load_3h']} cash-outs in the last 3 h")
        if a["hold_rate_30d"] < 0.6:
            reasons.append(f"30-day hold success {a['hold_rate_30d'] * 100:.0f}%")
        out.append({"agent": a, "severity": sev, "risk": round(1 - p200, 4), "action": action,
                    "detail": detail, "reason": "; ".join(reasons)})
    out.sort(key=lambda c: -c["risk"])
    return out


def generate_alerts(db: Session, tenant_id: str, as_of: datetime, actor: str = "system",
                    forecast_agents: list[dict] | None = None) -> list[Alert]:
    """Create alerts for at-risk agents that have no open or actioned alert. Idempotent."""
    if forecast_agents is None:
        from .forecast import network_forecast

        forecast_agents = network_forecast(db, tenant_id)["agents"]
    active = set(db.execute(select(Alert.agent_id).where(
        Alert.tenant_id == tenant_id, Alert.status.in_(("open", "actioned")))).scalars())
    created = []
    for c in build_candidates(forecast_agents):
        if c["agent"]["id"] in active:
            continue
        al = Alert(tenant_id=tenant_id, agent_id=c["agent"]["id"], ts=as_of, severity=c["severity"],
                   reason=c["reason"], suggested_action=c["action"], action_detail=c["detail"],
                   risk_score=c["risk"], status="open", updated_at=as_of, source="projected")
        db.add(al)
        db.flush()
        db.add(AlertEvent(alert_id=al.id, ts=as_of, actor=actor, from_status=None, to_status="open",
                          note="Raised from the 4-hour cash forecast."))
        created.append(al)
    db.flush()
    return created


def transition(db: Session, alert: Alert, to_status: str, actor: str, note: str = "",
               at: datetime | None = None) -> AlertEvent:
    if to_status not in STATUSES:
        raise WorkflowError(f"Unknown status '{to_status}'.")
    if to_status not in TRANSITIONS[alert.status]:
        raise WorkflowError(f"Cannot move an alert from {alert.status} to {to_status}.")
    at = at or utcnow()
    ev = AlertEvent(alert_id=alert.id, ts=at, actor=actor, from_status=alert.status, to_status=to_status,
                    note=note.strip()[:2000])
    if to_status == "actioned":
        alert.actioned_by = actor
    alert.status = to_status
    alert.updated_at = at
    db.add(ev)
    db.flush()
    return ev


def seed_alert_history(db: Session, tenant_id: str, fb: FeatureBuilder, model, as_of: datetime,
                       rng: np.random.Generator, days: int = 14) -> None:
    """Past alerts (resolved or actioned) with a realistic audit trail, for the demo tenant."""
    agents = db.execute(select(Agent).where(Agent.tenant_id == tenant_id, Agent.status == "live")).scalars().all()
    actors = ["Ops lead (demo)", "Area manager, Gaborone (demo)", "Area manager, Francistown (demo)"]
    notes = {
        "float_topup": ["Super-agent delivered float.", "Agent topped up from bank branch."],
        "rebalance": ["Customers redirected in app.", "Float moved between neighbouring agents."],
        "notify_agent": ["Agent checked in after SMS.", "Called agent; confirmed status."],
    }
    for d in range(days, 0, -1):
        t = (as_of - timedelta(days=d)).replace(hour=10, minute=0)
        X = fb.frame([(a.id, t, amt) for a in agents for amt in (200, 500)])
        p = model.predict_proba(X)
        entries = []
        for i, a in enumerate(agents):
            row = X.iloc[2 * i]
            entries.append({"id": a.id, "name": a.name, "city": a.city, "lat": a.lat, "lng": a.lng,
                            "float_band": a.float_band, "hours_since_checkin": float(row["hours_since_checkin"]),
                            "last_checkin_status": int(row["last_checkin_status"]),
                            "hold_rate_30d": float(row["hold_rate_30d"]), "queue_load_3h": int(row["queue_load_3h"]),
                            "p": {"4h": {"200": float(p[2 * i]), "500": float(p[2 * i + 1])}}})
        for c in build_candidates(entries)[:12]:
            al = Alert(tenant_id=tenant_id, agent_id=c["agent"]["id"], ts=t, severity=c["severity"],
                       reason=c["reason"], suggested_action=c["action"], action_detail=c["detail"],
                       risk_score=c["risk"], status="open", updated_at=t, source="projected")
            db.add(al)
            db.flush()
            db.add(AlertEvent(alert_id=al.id, ts=t, actor="system", to_status="open",
                              note="Raised from the 4-hour cash forecast."))
            actor = actors[0] if rng.random() < 0.5 else (actors[1] if c["agent"]["city"] == "Gaborone" else actors[2])
            t1 = t + timedelta(minutes=int(rng.integers(15, 150)))
            if rng.random() < 0.12:
                transition(db, al, "resolved", actor, "Dismissed: agent confirmed enough cash.", t1)
                continue
            transition(db, al, "actioned", actor, rng.choice(notes[c["action"]]), t1)
            if d > 1 or rng.random() < 0.5:
                transition(db, al, "resolved", actor, "Next check-in reported cash.",
                           t1 + timedelta(minutes=int(rng.integers(60, 420))))
    db.flush()
