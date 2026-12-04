from datetime import datetime

import pytest

from rekwano import alerts


def fc(id_, p200, p500, city="Gaborone", lat=-24.65, lng=25.91, hsc=1.0, st=1, band="mid", q=0, rate=0.8):
    return {"id": id_, "name": f"Agent {id_}", "city": city, "lat": lat, "lng": lng, "float_band": band,
            "hours_since_checkin": hsc, "last_checkin_status": st, "hold_rate_30d": rate, "queue_load_3h": q,
            "p": {"4h": {"200": p200, "500": p500}}}


def test_classify_thresholds():
    assert alerts.classify(0.2, 0.1) == "critical"
    assert alerts.classify(0.4, 0.3) == "high"
    assert alerts.classify(0.55, 0.2) == "medium"
    assert alerts.classify(0.55, 0.3) is None
    assert alerts.classify(0.9, 0.1) is None


def test_suggested_actions():
    stale = fc("A", 0.2, 0.1, hsc=9)
    assert alerts.suggest_action(stale, [])[0] == "notify_agent"
    assert alerts.suggest_action(fc("A", 0.2, 0.1, st=-1), [])[0] == "notify_agent"
    fresh = fc("A", 0.2, 0.1)
    neighbour = {**fc("B", 0.92, 0.7), "_km": 0.8}
    action, detail = alerts.suggest_action(fresh, [neighbour])
    assert action == "rebalance" and "Agent B" in detail
    assert alerts.suggest_action(fresh, [])[0] == "float_topup"


def test_build_candidates_ranks_by_risk_and_skips_safe_agents():
    cands = alerts.build_candidates([fc("A", 0.4, 0.3), fc("B", 0.1, 0.05), fc("C", 0.95, 0.9)])
    assert [c["agent"]["id"] for c in cands] == ["B", "A"]
    assert cands[0]["severity"] == "critical"


def test_workflow_transitions_and_audit_trail(seeded):
    from rekwano.db import SessionLocal
    from rekwano.models import Alert, AlertEvent

    with SessionLocal() as db:
        al = Alert(tenant_id="demo-bw", agent_id="AG-GAB-001", ts=datetime(2026, 11, 27, 10), severity="high",
                   reason="test", suggested_action="float_topup", status="open")
        db.add(al)
        db.flush()
        alerts.transition(db, al, "actioned", "Tester", "called the agent")
        assert al.status == "actioned" and al.actioned_by == "Tester"
        with pytest.raises(alerts.WorkflowError):
            alerts.transition(db, al, "actioned", "Tester")
        alerts.transition(db, al, "resolved", "Tester", "cash confirmed")
        with pytest.raises(alerts.WorkflowError):
            alerts.transition(db, al, "actioned", "Tester")  # must reopen first
        alerts.transition(db, al, "open", "Tester", "reopened")
        with pytest.raises(alerts.WorkflowError):
            alerts.transition(db, al, "bogus", "Tester")
        db.commit()
        evs = db.query(AlertEvent).filter(AlertEvent.alert_id == al.id).order_by(AlertEvent.id).all()
        assert [(e.from_status, e.to_status) for e in evs] == [("open", "actioned"), ("actioned", "resolved"),
                                                               ("resolved", "open")]
        assert evs[0].note == "called the agent"


def test_generate_is_idempotent(seeded):
    from rekwano.context import as_of
    from rekwano.db import SessionLocal

    with SessionLocal() as db:
        now = as_of(db, "demo-bw")
        alerts.generate_alerts(db, "demo-bw", now)
        db.commit()
        assert alerts.generate_alerts(db, "demo-bw", now) == []
