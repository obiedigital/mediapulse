import io

import numpy as np
import pandas as pd

from conftest import token


def test_requires_auth(client):
    assert client.get("/api/overview").status_code == 401


def test_overview_kpis_are_labelled_and_drill(client):
    h = token(client, "u-ops")
    d = client.get("/api/overview?range=7d&amount=200", headers=h).json()
    kinds = {k["key"]: k["kind"] for k in d["kpis"]}
    assert kinds == {"requests": "observed", "success": "observed", "avoided": "simulated", "live": "observed",
                     "at_risk": "projected"}
    assert len(d["agents"]) > 100
    for k in d["kpis"]:
        r = client.get(f"/api/drill/{k['drill']}?range=7d&amount=200", headers=h)
        assert r.status_code == 200, (k["key"], r.text)
        body = r.json()
        if k["format"] == "int" and k["key"] != "avoided":
            assert body["total"] == k["value"], k["key"]


def test_me_marks_demo_tenant(client):
    d = client.get("/api/me", headers=token(client, "u-ops")).json()
    assert d["tenant"]["is_demo"] is True
    assert d["model_version"] == "v1.2"


def test_agent_profile_has_drivers(client):
    h = token(client, "u-ops")
    d = client.get("/api/agents/AG-GAB-002?amount=500", headers=h).json()
    assert {f["horizon"] for f in d["forecast"]} == {"1h", "4h", "eod"}
    assert "Last check-in" in d["forecast"][0]["contributions"]
    assert d["peers"]["city"]["agents"] > 10
    assert "balance" not in str(d).lower()


def test_area_manager_is_scoped_to_city(client):
    h = token(client, "u-fra")
    agents = client.get("/api/agents?city=Gaborone", headers=h).json()
    assert agents and {a["city"] for a in agents} == {"Francistown"}
    assert client.get("/api/agents/AG-GAB-001", headers=h).status_code == 404


def test_alert_workflow_persists_and_is_audited(client):
    ops, data = token(client, "u-ops"), token(client, "u-data")
    alerts = client.get("/api/alerts?status=open", headers=ops).json()["alerts"]
    assert alerts
    aid = alerts[0]["id"]
    assert client.post(f"/api/alerts/{aid}/transition", json={"to": "actioned"}, headers=data).status_code == 403
    r = client.post(f"/api/alerts/{aid}/transition", json={"to": "actioned", "note": "Float requested"}, headers=ops)
    assert r.status_code == 200 and r.json()["status"] == "actioned"
    assert client.post(f"/api/alerts/{aid}/transition", json={"to": "actioned"}, headers=ops).status_code == 409
    d = client.get(f"/api/alerts/{aid}", headers=data).json()
    assert d["status"] == "actioned" and d["actioned_by"] == "Ops lead (demo)"
    assert [e["to"] for e in d["events"]][-2:] == ["open", "actioned"]
    audit = client.get("/api/audit", headers=ops).json()
    assert audit[0]["alert_id"] == aid and audit[0]["note"] == "Float requested"


def test_backtest_csv_upload_builds_model_performance(client):
    r = np.random.default_rng(3)
    n = 2000
    y = r.integers(0, 2, n)
    p = np.clip(y * 0.6 + r.uniform(0, 0.4, n), 0, 1)
    base = np.where(r.random(n) < 0.6, y, 1 - y)
    df = pd.DataFrame({"timestamp": pd.date_range("2026-10-01", periods=n, freq="37min"), "agent_id": "x",
                       "amount": 200, "outcome": y, "p": p, "baseline": base})
    files = {"file": ("bt.csv", io.BytesIO(df.to_csv(index=False).encode()), "text/csv")}
    form = {"version": "bt-test", "source": "measured", "notes": "from app logs"}
    assert client.post("/api/model/backtest", files=files, data=form, headers=token(client, "u-ops")).status_code == 403
    files = {"file": ("bt.csv", io.BytesIO(df.to_csv(index=False).encode()), "text/csv")}
    up = client.post("/api/model/backtest", files=files, data=form, headers=token(client, "u-data"))
    assert up.status_code == 200, up.text
    run = up.json()
    assert run["source"] == "measured" and run["n_test"] == n
    perf = client.get(f"/api/model/performance?run_id={run['id']}", headers=token(client, "u-data")).json()
    assert perf["run"]["summary"]["version"] == "bt-test"
    assert perf["run"]["engine"]["accuracy"] > perf["run"]["baseline"]["accuracy"]
    assert perf["run"]["calibration"] and perf["run"]["rolling"] and perf["run"]["thresholds"]


def test_backtest_csv_validation(client):
    bad = io.BytesIO(b"ts,y\n2026-01-01,1\n")
    r = client.post("/api/model/backtest", files={"file": ("b.csv", bad, "text/csv")},
                    data={"source": "measured"}, headers=token(client, "u-data"))
    assert r.status_code == 422 and "p_engine" in r.json()["detail"]


def test_export_carries_demo_tag(client):
    r = client.get("/api/export/alerts.csv", headers=token(client, "u-ops"))
    assert r.status_code == 200 and r.text.startswith("# DEMO DATA")


def test_ingest_requires_dsa_for_production_tenant(client):
    admin = token(client, "u-admin")
    assert client.post("/api/admin/tenants", json={"id": "prod-test", "name": "Prod test"}, headers=admin).status_code == 200
    from rekwano.auth import issue_token

    h = {"Authorization": "Bearer " + issue_token("svc", "svc", "admin", "prod-test", None)}
    ev = [{"agent_id": "AG-X", "ts": "2026-11-27T09:00:00", "type": "checkin_cash"}]
    r = client.post("/api/ingest/events", json=ev, headers=h)
    assert r.status_code == 403 and "data-sharing agreement" in r.json()["detail"]


def test_api_key_ingest_hashes_customer_ids(client):
    admin = token(client, "u-admin")
    key = client.post("/api/admin/api-keys", json={"name": "test"}, headers=admin).json()["key"]
    ev = [{"agent_id": "AG-GAB-003", "ts": "2026-11-27T09:59:00", "type": "hold_completed", "amount": 200,
           "customer_id": "26771234567"}]
    r = client.post("/api/ingest/events", json=ev, headers={"X-API-Key": key})
    assert r.status_code == 200
    from rekwano.db import SessionLocal
    from rekwano.models import Event

    with SessionLocal() as db:
        e = db.query(Event).order_by(Event.id.desc()).first()
        assert e.customer_hash and "2677" not in e.customer_hash and len(e.customer_hash) == 16


def test_access_log_records_requests(client):
    admin = token(client, "u-admin")
    client.get("/api/overview", headers=admin)
    log = client.get("/api/admin/access-log", headers=admin).json()
    assert any(r["path"].startswith("/api/overview") and r["user_id"] == "u-admin" for r in log)


def test_sandbox_endpoint(client):
    h = token(client, "u-ops")
    r1 = client.post("/api/sandbox/run", json={"city": "gab", "record": True}, headers=h).json()
    r2 = client.post("/api/sandbox/run", json={"sid": r1["sid"], "live": True}, headers=h).json()
    assert r2["sid"] == r1["sid"] and r2["stats"]["n"] == 2 and len(r2["ranked"]) == 12


def test_retrain_creates_and_deploys_run(client):
    r = client.post("/api/model/retrain", headers=token(client, "u-data"))
    assert r.status_code == 200, r.text
    assert r.json()["deployed"] and r.json()["version"] == "v1.3"
    assert client.get("/api/me", headers=token(client, "u-ops")).json()["model_version"] == "v1.3"
