"""Snapshot the demo API into JSON files for the static preview (web/demo).

    cd api && . .venv/bin/activate && python ../web/demo/export_data.py

Writes web/demo/public/data/. Everything exported is DEMO DATA from the seeded demo tenant.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "api"))

from fastapi.testclient import TestClient  # noqa: E402

from rekwano.main import app  # noqa: E402

OUT = HERE / "public" / "data"
CITIES = ["all", "Gaborone", "Francistown"]
RANGES = ["24h", "7d", "30d", "90d"]
AMOUNTS = [100, 200, 500, 1000]
HORIZONS = ["1h", "4h", "eod"]
DRILL_ROWS = 100


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "agents").mkdir(exist_ok=True)
    (OUT / "drill").mkdir(exist_ok=True)
    c = TestClient(app)

    def login(uid):
        return {"Authorization": "Bearer " + c.post("/api/auth/demo-login", json={"user_id": uid}).json()["token"]}

    admin = login("u-admin")

    def get(path, h=admin):
        r = c.get("/api" + path, headers=h)
        assert r.status_code == 200, (path, r.status_code, r.text[:200])
        return r.json()

    def cq(city):
        return "" if city == "all" else f"&city={city}"

    def write(name, obj):
        (OUT / name).write_text(json.dumps(obj, separators=(",", ":")))

    personas = get("/auth/personas")
    core = {"personas": personas, "me": {p["id"]: get("/me", login(p["id"])) for p in personas}}

    # forecasts for the whole network, one per payday mode
    core["forecast"] = {}
    for mode in ("auto", "on", "off"):
        f = get(f"/forecast?payday={mode}&amount=200")
        core["forecast"][mode] = {k: f[k] for k in ("as_of", "model_version", "horizons", "payday", "payday_mode", "agents")}
    core["effects"] = {city: get(f"/forecast?payday=auto&amount=200{cq(city)}")["effects"] for city in CITIES}
    core["registry"] = [{k: a[k] for k in ("id", "name", "area", "city", "float_band", "status", "lat", "lng",
                                           "hold_rate_30d", "hours_since_checkin")} for a in get("/agents?amount=200")]

    ov = {}
    for city in CITIES:
        for rng in RANGES:
            for amt in AMOUNTS:
                for h in HORIZONS:
                    d = get(f"/overview?range={rng}&amount={amt}&horizon={h}{cq(city)}")
                    ov[f"{city}|{rng}|{amt}|{h}"] = {k: v for k, v in d.items() if k not in ("agents", "areas")}
    core["overview"] = ov
    core["impact"] = {f"{city}|{rng}": get(f"/impact?range={rng}{cq(city)}") for city in CITIES for rng in RANGES}

    perf = get("/model/performance")
    core["model"] = {"default": perf, **{str(r["id"]): get(f"/model/performance?run_id={r['id']}") for r in perf["runs"]}}

    lst = get("/alerts?status=all&days=14")
    core["alerts"] = [get(f"/alerts/{a['id']}") for a in lst["alerts"]]

    core["admin"] = {k: get(p) for k, p in {
        "data_quality": "/admin/data-quality", "users": "/admin/users", "data_sources": "/admin/data-sources",
        "api_keys": "/admin/api-keys", "tenants": "/admin/tenants", "access_log": "/admin/access-log?limit=150"}.items()}
    write("core.json", core)

    for metric in ("requests", "requests_failed", "avoided", "cohort_2", "cohort_3", "cohort_4"):
        for city in CITIES:
            write(f"drill/{metric}_{city}.json",
                  {rng: get(f"/drill/{metric}?range={rng}&amount=200&limit={DRILL_ROWS}{cq(city)}") for rng in RANGES})

    for a in core["registry"]:
        prof = get(f"/agents/{a['id']}?amount=200&days=30")
        prof["explain"] = {"200": prof.pop("forecast")}
        if a["status"] == "live":
            for amt in (100, 500, 1000):
                prof["explain"][str(amt)] = get(f"/forecast/{a['id']}?amount={amt}")
        prof["events_drill"] = get(f"/drill/events?agent_id={a['id']}&range=30d&limit={DRILL_ROWS}")
        write(f"agents/{a['id']}.json", prof)

    total = sum(p.stat().st_size for p in OUT.rglob("*.json"))
    print(f"wrote {len(list(OUT.rglob('*.json')))} files, {total / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
