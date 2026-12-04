"""FastAPI application: the reKwano Intelligence Portal API."""
from __future__ import annotations

import csv
import hashlib
import hmac
import io
import time
from datetime import datetime, timedelta
from typing import Literal

import numpy as np
import pandas as pd
from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from . import alerts as alerts_mod
from . import context, livefeed, metrics, sandbox, training
from .auth import (
    PERMISSIONS, ROLE_LABELS, ROLES, Principal, current_principal, issue_token, new_api_key, require,
)
from .backtest import BacktestError, import_backtest
from .config import settings
from .db import SessionLocal, get_db, init_db
from .engine import tier
from .features import FEATURES
from .forecast import area_rollup, explain, network_forecast
from .models import utcnow
from .models import (
    AccessLog, Agent, Alert, AlertEvent, ApiKey, DataSource, Event, ModelRun, Outcome, Prediction, Request as Req,
    SavedView, Tenant, User,
)
from .profile import agent_profile
from .world import AMOUNTS

def _clean(o):
    """Replace NaN/inf with null so every response is valid JSON."""
    if isinstance(o, float):
        return o if np.isfinite(o) else None
    if isinstance(o, dict):
        return {k: _clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [_clean(v) for v in o]
    if isinstance(o, np.generic):
        return _clean(o.item())
    return o


class SafeJSON(JSONResponse):
    def render(self, content) -> bytes:
        return super().render(_clean(content))


app = FastAPI(default_response_class=SafeJSON, title="reKwano Intelligence Portal API", version="1.0.0",
              description="Cash availability forecasts for mobile money agent networks. "
                          "Shows status tiers and probabilities only; moves no money and stores no balances.")
app.add_middleware(GZipMiddleware, minimum_size=1000)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])


@app.on_event("startup")
def _startup() -> None:
    init_db()


@app.middleware("http")
async def access_log(request: Request, call_next):
    """Data Protection Act: log who accessed which resource, when."""
    resp = await call_next(request)
    path = request.url.path
    if path.startswith("/api/") and path not in ("/api/health", "/api/stream") and request.method != "OPTIONS":
        p: Principal | None = getattr(request.state, "principal", None)
        try:
            with SessionLocal() as db:
                db.add(AccessLog(ts=utcnow(), tenant_id=p.tenant_id if p else None,
                                 user_id=p.user_id if p else None, role=p.role if p else None,
                                 method=request.method, path=(path + ("?" + request.url.query if request.url.query else ""))[:300],
                                 status=resp.status_code))
                db.commit()
        except Exception:  # noqa: BLE001 - never fail a request because of logging
            pass
    return resp


def tenant_of(db: Session, p: Principal) -> Tenant:
    t = db.get(Tenant, p.tenant_id)
    if not t:
        raise HTTPException(404, "Tenant not found. Run the seed script first.")
    return t


def scoped_agent(db: Session, p: Principal, agent_id: str) -> Agent:
    a = db.execute(select(Agent).where(Agent.id == agent_id, Agent.tenant_id == p.tenant_id)).scalar_one_or_none()
    if not a or (p.scope_city and a.city != p.scope_city):
        raise HTTPException(404, "Agent not found.")
    return a


# ======================================================================= auth & session ========
@app.get("/api/health")
def health(db: Session = Depends(get_db)):
    n = db.execute(select(func.count(Tenant.id))).scalar()
    return {"ok": True, "tenants": n}


@app.get("/api/auth/personas")
def personas(db: Session = Depends(get_db)):
    if not settings.demo_auth:
        raise HTTPException(404, "Demo sign-in is disabled. Use SSO.")
    users = db.execute(select(User).where(User.active)).scalars().all()
    return [{"id": u.id, "name": u.name, "role": u.role, "role_label": ROLE_LABELS[u.role], "scope_city": u.scope_city,
             "tenant_id": u.tenant_id} for u in users]


class DemoLogin(BaseModel):
    user_id: str


@app.post("/api/auth/demo-login")
def demo_login(body: DemoLogin, request: Request, db: Session = Depends(get_db)):
    if not settings.demo_auth:
        raise HTTPException(404, "Demo sign-in is disabled. Use SSO.")
    u = db.get(User, body.user_id)
    if not u or not u.active:
        raise HTTPException(404, "Unknown persona.")
    request.state.principal = Principal(u.id, u.name, u.role, u.tenant_id, u.scope_city)
    return {"token": issue_token(u.id, u.name, u.role, u.tenant_id, u.scope_city)}


@app.get("/api/me")
def me(p: Principal = Depends(current_principal), db: Session = Depends(get_db)):
    t = tenant_of(db, p)
    model = context.get_meta(db, p.tenant_id, "deployed_model")
    return {
        "user": {"id": p.user_id, "name": p.name, "role": p.role, "role_label": ROLE_LABELS.get(p.role, p.role),
                 "scope_city": p.scope_city},
        "permissions": sorted(k for k, v in PERMISSIONS.items() if p.role in v),
        "tenant": {"id": t.id, "name": t.name, "is_demo": t.is_demo, "country": t.country,
                   "retention_days": t.retention_days, "dsa_signed": t.dsa_signed_at is not None},
        "as_of": context.as_of(db, p.tenant_id).isoformat(timespec="minutes"),
        "data_start": context.get_meta(db, p.tenant_id, "data_start"),
        "model_version": model,
        "cities": [c for (c,) in db.execute(select(Agent.city).where(Agent.tenant_id == p.tenant_id).distinct())],
        "flags": {"maxit_embed": settings.flag_maxit_embed},
    }


# ======================================================================= network & agents ======
Range = Literal["24h", "7d", "30d", "90d"]
Horizon = Literal["1h", "4h", "eod"]


@app.get("/api/overview")
def overview(city: str | None = None, range: Range = "7d", amount: int = 200, horizon: Horizon = "4h",
             p: Principal = Depends(require("view")), db: Session = Depends(get_db)):
    if amount not in AMOUNTS:
        raise HTTPException(422, f"amount must be one of {AMOUNTS}")
    return metrics.overview(db, p.tenant_id, p.city(city), range, amount, horizon)


@app.get("/api/drill/{metric}")
def drill(metric: str, city: str | None = None, range: Range = "7d", amount: int = 200, horizon: Horizon = "4h",
          agent_id: str | None = None, limit: int = Query(300, le=5000),
          p: Principal = Depends(require("view")), db: Session = Depends(get_db)):
    if agent_id:
        scoped_agent(db, p, agent_id)
    try:
        return metrics.drill(db, p.tenant_id, metric, p.city(city), range, amount, horizon, limit, agent_id)
    except KeyError:
        raise HTTPException(404, f"Unknown metric '{metric}'.") from None


@app.get("/api/agents")
def list_agents(city: str | None = None, amount: int = 200, p: Principal = Depends(require("view")),
                db: Session = Depends(get_db)):
    city = p.city(city)
    fc = {a["id"]: a for a in network_forecast(db, p.tenant_id)["agents"]}
    q = select(Agent).where(Agent.tenant_id == p.tenant_id)
    if city:
        q = q.where(Agent.city == city)
    out = []
    for a in db.execute(q.order_by(Agent.city, Agent.area, Agent.name)).scalars():
        f = fc.get(a.id)
        pv = f["p"]["1h"][str(amount)] if f else None
        out.append({"id": a.id, "name": a.name, "area": a.area, "city": a.city, "float_band": a.float_band,
                    "status": a.status, "lat": a.lat, "lng": a.lng, "p_1h": pv, "tier": tier(pv) if pv is not None else None,
                    "hold_rate_30d": f["hold_rate_30d"] if f else None,
                    "hours_since_checkin": f["hours_since_checkin"] if f else None})
    return out


@app.get("/api/agents/{agent_id}")
def get_agent(agent_id: str, amount: int = 200, days: int = Query(30, ge=7, le=90),
              p: Principal = Depends(require("view")), db: Session = Depends(get_db)):
    scoped_agent(db, p, agent_id)
    return agent_profile(db, p.tenant_id, agent_id, amount, days)


# ======================================================================= forecast ==============
_effects_cache: dict = {}


def _effects(db: Session, tenant_id: str, city: str | None) -> dict:
    key = (tenant_id, city, context.data_version(db, tenant_id))
    if key in _effects_cache:
        return _effects_cache[key]
    q = select(Req.ts, Req.amount, Req.routed_ok).where(Req.tenant_id == tenant_id)
    if city:
        q = q.where(Req.city == city)
    df = pd.DataFrame(db.execute(q).all(), columns=["ts", "amount", "ok"])
    df["ts"] = pd.to_datetime(df["ts"])
    df["ok"] = df["ok"].astype(float)
    df["dom"], df["hour"], df["wd"] = df["ts"].dt.day, df["ts"].dt.hour, df["ts"].dt.weekday
    dom = df.groupby("dom").agg(success=("ok", "mean"), requests=("ok", "size"))
    n_months = max(1, df["ts"].dt.to_period("M").nunique())
    hour = df.groupby(["hour", "amount"])["ok"].mean().unstack()
    res = {
        "day_of_month": [{"day": int(d), "success": round(float(r.success), 4),
                          "requests_per_day": round(float(r.requests) / n_months, 1),
                          "payday": bool(d >= 25 or d <= 2)} for d, r in dom.iterrows()],
        "hour": [{"hour": int(h), **{str(a): round(float(v), 4) for a, v in r.items() if not np.isnan(v)}}
                 for h, r in hour.iterrows()],
        "weekday": [{"weekday": int(w), "success": round(float(v), 4)} for w, v in df.groupby("wd")["ok"].mean().items()],
    }
    if len(_effects_cache) > 16:
        _effects_cache.clear()
    _effects_cache[key] = res
    return res


@app.get("/api/forecast")
def forecast(city: str | None = None, amount: int = 200, payday: Literal["auto", "on", "off"] = "auto",
             p: Principal = Depends(require("view")), db: Session = Depends(get_db)):
    city = p.city(city)
    fc = network_forecast(db, p.tenant_id, payday)
    agents = [a for a in fc["agents"] if not city or a["city"] == city]
    base = network_forecast(db, p.tenant_id, "off") if payday != "off" else fc
    base_by = {a["id"]: a for a in base["agents"]}
    on = network_forecast(db, p.tenant_id, "on")
    on_by = {a["id"]: a for a in on["agents"]}
    # payday effect: average drop in P(amount at 4h) when the payday window is switched on
    effect = {str(amt): round(float(np.mean([on_by[a["id"]]["p"]["4h"][str(amt)] - base_by[a["id"]]["p"]["4h"][str(amt)]
                                             for a in agents])), 4) if agents else 0 for amt in AMOUNTS}
    return {**{k: fc[k] for k in ("as_of", "model_version", "horizons", "payday", "payday_mode")},
            "agents": agents, "areas": area_rollup(agents, amount), "payday_effect_4h": effect,
            "effects": _effects(db, p.tenant_id, city)}


@app.get("/api/forecast/{agent_id}")
def forecast_agent(agent_id: str, amount: int = 200, payday: Literal["auto", "on", "off"] = "auto",
                   p: Principal = Depends(require("view")), db: Session = Depends(get_db)):
    scoped_agent(db, p, agent_id)
    return explain(db, p.tenant_id, agent_id, amount, payday)


class PredictBody(BaseModel):
    agent_id: str
    amount: int
    request_id: int | None = None


@app.post("/api/predict")
def predict(body: PredictBody, p: Principal = Depends(require("view")), db: Session = Depends(get_db)):
    """Score one agent now and log the prediction for the learning loop."""
    scoped_agent(db, p, body.agent_id)
    now = context.as_of(db, p.tenant_id)
    model = context.deployed_model(db, p.tenant_id)
    X = context.builder(db, p.tenant_id, now).frame([(body.agent_id, now, body.amount)])
    pr = float(model.predict_proba(X)[0])
    contrib = model.contributions(X)[0]
    contrib.pop("_base")
    feats = {k: float(X.iloc[0][k]) for k in FEATURES}
    is_demo = tenant_of(db, p).is_demo
    row = Prediction(tenant_id=p.tenant_id, ts=now, agent_id=body.agent_id, amount=body.amount, p_cash=pr,
                     features_json=feats, model_version=model.version, request_id=body.request_id,
                     source="simulated" if is_demo else "observed")
    db.add(row)
    db.commit()
    return {"prediction_id": row.id, "p_cash": pr, "tier": tier(pr), "contributions": contrib, "features": feats,
            "model_version": model.version}


class OutcomeBody(BaseModel):
    prediction_id: int
    success: bool


@app.post("/api/outcomes")
def record_outcome(body: OutcomeBody, p: Principal = Depends(require("events:write")), db: Session = Depends(get_db)):
    pr = db.get(Prediction, body.prediction_id)
    if not pr or pr.tenant_id != p.tenant_id:
        raise HTTPException(404, "Prediction not found.")
    if db.get(Outcome, pr.id):
        raise HTTPException(409, "Outcome already recorded.")
    db.add(Outcome(prediction_id=pr.id, success=body.success, ts=utcnow()))
    db.commit()
    return {"ok": True}


# ======================================================================= alerts ================
def _alert_dict(a: Alert, ag: Agent, events: list[AlertEvent] | None = None) -> dict:
    d = {"id": a.id, "ts": a.ts.isoformat(timespec="minutes"), "severity": a.severity, "reason": a.reason,
         "suggested_action": a.suggested_action, "action_label": alerts_mod.ACTIONS.get(a.suggested_action),
         "action_detail": a.action_detail, "risk": a.risk_score, "status": a.status, "actioned_by": a.actioned_by,
         "updated_at": a.updated_at.isoformat(timespec="minutes"), "source": a.source,
         "agent": {"id": ag.id, "name": ag.name, "area": ag.area, "city": ag.city, "float_band": ag.float_band}}
    if events is not None:
        d["events"] = [{"id": e.id, "ts": e.ts.isoformat(timespec="minutes"), "actor": e.actor, "from": e.from_status,
                        "to": e.to_status, "note": e.note} for e in events]
    return d


SEV_ORDER = {"critical": 0, "high": 1, "medium": 2}


@app.get("/api/alerts")
def list_alerts(status: str | None = "active", city: str | None = None, severity: str | None = None,
                days: int = Query(14, le=90), p: Principal = Depends(require("view")), db: Session = Depends(get_db)):
    city = p.city(city)
    now = context.as_of(db, p.tenant_id)
    q = (select(Alert, Agent).join(Agent, Agent.id == Alert.agent_id)
         .where(Alert.tenant_id == p.tenant_id, Alert.ts > now - timedelta(days=days)))
    if status == "active":
        q = q.where(Alert.status.in_(("open", "actioned")))
    elif status and status != "all":
        q = q.where(Alert.status == status)
    if city:
        q = q.where(Agent.city == city)
    if severity:
        q = q.where(Alert.severity == severity)
    rows = db.execute(q).all()
    rows.sort(key=lambda r: (r[0].status == "resolved", SEV_ORDER.get(r[0].severity, 9), -r[0].risk_score))
    counts = dict(db.execute(select(Alert.status, func.count(Alert.id)).join(Agent, Agent.id == Alert.agent_id)
                             .where(Alert.tenant_id == p.tenant_id, Alert.ts > now - timedelta(days=days),
                                    *([Agent.city == city] if city else [])).group_by(Alert.status)).all())
    return {"as_of": now.isoformat(timespec="minutes"), "counts": counts,
            "alerts": [_alert_dict(a, ag) for a, ag in rows]}


@app.get("/api/alerts/{alert_id}")
def get_alert(alert_id: int, p: Principal = Depends(require("view")), db: Session = Depends(get_db)):
    a = db.get(Alert, alert_id)
    if not a or a.tenant_id != p.tenant_id:
        raise HTTPException(404, "Alert not found.")
    ag = scoped_agent(db, p, a.agent_id)
    evs = db.execute(select(AlertEvent).where(AlertEvent.alert_id == a.id).order_by(AlertEvent.ts, AlertEvent.id)).scalars().all()
    return _alert_dict(a, ag, list(evs))


class TransitionBody(BaseModel):
    to: Literal["open", "actioned", "resolved"]
    note: str = Field("", max_length=2000)


@app.post("/api/alerts/{alert_id}/transition")
def transition_alert(alert_id: int, body: TransitionBody, p: Principal = Depends(require("alerts:write")),
                     db: Session = Depends(get_db)):
    a = db.get(Alert, alert_id)
    if not a or a.tenant_id != p.tenant_id:
        raise HTTPException(404, "Alert not found.")
    scoped_agent(db, p, a.agent_id)
    try:
        alerts_mod.transition(db, a, body.to, p.name, body.note)
    except alerts_mod.WorkflowError as e:
        raise HTTPException(409, str(e)) from e
    db.commit()
    livefeed.publish(p.tenant_id, "alert", {"id": a.id, "status": a.status, "actor": p.name})
    return get_alert(alert_id, p, db)


@app.post("/api/alerts/generate")
def generate(p: Principal = Depends(require("alerts:write")), db: Session = Depends(get_db)):
    now = context.as_of(db, p.tenant_id)
    created = alerts_mod.generate_alerts(db, p.tenant_id, now, actor=p.name)
    db.commit()
    if created:
        livefeed.publish(p.tenant_id, "alerts_generated", {"count": len(created)})
    return {"created": len(created)}


@app.get("/api/audit")
def audit(limit: int = Query(200, le=2000), p: Principal = Depends(require("view")), db: Session = Depends(get_db)):
    q = (select(AlertEvent, Alert, Agent).join(Alert, Alert.id == AlertEvent.alert_id)
         .join(Agent, Agent.id == Alert.agent_id).where(Alert.tenant_id == p.tenant_id))
    if p.scope_city:
        q = q.where(Agent.city == p.scope_city)
    rows = db.execute(q.order_by(AlertEvent.ts.desc(), AlertEvent.id.desc()).limit(limit)).all()
    return [{"id": e.id, "ts": e.ts.isoformat(timespec="minutes"), "actor": e.actor, "from": e.from_status, "to": e.to_status,
             "note": e.note, "alert_id": a.id, "severity": a.severity, "agent": {"id": ag.id, "name": ag.name, "city": ag.city}}
            for e, a, ag in rows]


# ======================================================================= model performance =====
@app.get("/api/model/performance")
def model_performance(run_id: int | None = None, p: Principal = Depends(require("view")), db: Session = Depends(get_db)):
    return metrics.model_performance(db, p.tenant_id, run_id)


@app.post("/api/model/backtest")
async def upload_backtest(file: UploadFile = File(...), version: str = Form("import"),
                          source: Literal["measured", "simulated"] = Form(...), notes: str = Form(""),
                          p: Principal = Depends(require("model:write")), db: Session = Depends(get_db)):
    raw = await file.read()
    if len(raw) > 50 * 1024 * 1024:
        raise HTTPException(413, "CSV is larger than 50 MB.")
    try:
        run = import_backtest(db, p.tenant_id, raw, version, source, notes, p.name)
    except BacktestError as e:
        raise HTTPException(422, str(e)) from e
    ds = db.execute(select(DataSource).where(DataSource.tenant_id == p.tenant_id, DataSource.kind == "csv")).scalar()
    if ds:
        ds.last_sync_at, ds.rows = utcnow(), (ds.rows or 0) + run.n_test
    db.commit()
    return metrics.run_summary(run)


@app.post("/api/model/retrain")
def retrain(deploy: bool = True, p: Principal = Depends(require("model:write")), db: Session = Depends(get_db)):
    try:
        run = training.retrain(db, p.tenant_id, p.name, deploy, tenant_of(db, p).is_demo)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    if deploy:
        alerts_mod.generate_alerts(db, p.tenant_id, context.as_of(db, p.tenant_id), actor="system")
    db.commit()
    return metrics.run_summary(run)


@app.post("/api/model/runs/{run_id}/deploy")
def deploy_run(run_id: int, p: Principal = Depends(require("model:write")), db: Session = Depends(get_db)):
    run = db.get(ModelRun, run_id)
    if not run or run.tenant_id != p.tenant_id or run.kind != "training":
        raise HTTPException(404, "Training run not found (imported backtests cannot be deployed).")
    for r in db.execute(select(ModelRun).where(ModelRun.tenant_id == p.tenant_id, ModelRun.deployed)).scalars():
        r.deployed = False
    run.deployed = True
    context.set_meta(db, p.tenant_id, "deployed_model", run.version)
    db.commit()
    context.clear_caches()
    return metrics.run_summary(run)


# ======================================================================= customer impact =======
@app.get("/api/impact")
def impact(city: str | None = None, range: Range = "30d", p: Principal = Depends(require("view")),
           db: Session = Depends(get_db)):
    return metrics.impact(db, p.tenant_id, p.city(city), range)


# ======================================================================= sandbox ===============
class SandboxBody(BaseModel):
    sid: str | None = None
    city: Literal["gab", "fra"] = "gab"
    amt: Literal[100, 200, 500, 1000] = 200
    day: int = Field(4, ge=0, le=6)
    hour: int = Field(15, ge=7, le=20)
    payday: bool = True
    record: bool = False
    live: bool = False
    reset: bool = False
    clock: str = ""


@app.post("/api/sandbox/run")
def sandbox_run(body: SandboxBody, p: Principal = Depends(require("view"))):
    sid, sb = sandbox.get_session(body.sid, body.city)
    if body.reset or sb.city != body.city:
        sb.reset(body.city)
    ctx = sandbox.live_scenario(sb) if body.live else sandbox.Ctx(body.amt, body.day, body.hour, body.payday)
    res = sb.run(ctx, record=body.record or body.live, clock=body.clock)
    return {"sid": sid, **res}


# ======================================================================= ingestion =============
class EventIn(BaseModel):
    agent_id: str
    ts: datetime
    type: Literal["checkin_cash", "checkin_no_cash", "hold_completed", "hold_failed"]
    amount: int | None = None
    customer_id: str | None = Field(None, description="Raw customer identifier. Hashed on arrival; never stored.")


def hash_customer_id(tenant_id: str, raw: str) -> str:
    return hmac.new((settings.jwt_secret + tenant_id).encode(), raw.encode(), hashlib.sha256).hexdigest()[:16]


def _ingest(db: Session, tenant: Tenant, rows: list[EventIn]) -> int:
    if not tenant.is_demo and not tenant.dsa_signed_at:
        raise HTTPException(403, "No data-sharing agreement is recorded for this tenant. Record one in Admin first.")
    ids = set(db.execute(select(Agent.id).where(Agent.tenant_id == tenant.id)).scalars())
    bad = sorted({r.agent_id for r in rows if r.agent_id not in ids})
    if bad:
        raise HTTPException(422, f"Unknown agent ids: {', '.join(bad[:10])}")
    for r in rows:
        db.add(Event(agent_id=r.agent_id, ts=r.ts.replace(tzinfo=None), type=r.type, amount=r.amount,
                     customer_hash=hash_customer_id(tenant.id, r.customer_id) if r.customer_id else None))
    return len(rows)


@app.post("/api/ingest/events")
def ingest_events(rows: list[EventIn], p: Principal = Depends(require("events:write")), db: Session = Depends(get_db)):
    if len(rows) > 10000:
        raise HTTPException(413, "At most 10,000 events per call.")
    n = _ingest(db, tenant_of(db, p), rows)
    ds = db.execute(select(DataSource).where(DataSource.tenant_id == p.tenant_id, DataSource.kind == "api_push")).scalar()
    if ds:
        ds.last_sync_at, ds.rows = utcnow(), (ds.rows or 0) + n
    db.commit()
    context.clear_caches()
    livefeed.publish(p.tenant_id, "events", {"count": n})
    return {"ingested": n}


# ======================================================================= admin =================
@app.get("/api/admin/tenants")
def admin_tenants(p: Principal = Depends(require("admin")), db: Session = Depends(get_db)):
    out = []
    for t in db.execute(select(Tenant)).scalars():
        n = db.execute(select(func.count(Agent.id)).where(Agent.tenant_id == t.id)).scalar()
        out.append({"id": t.id, "name": t.name, "country": t.country, "is_demo": t.is_demo, "agents": n,
                    "retention_days": t.retention_days, "dsa_reference": t.dsa_reference,
                    "dsa_signed_at": t.dsa_signed_at.isoformat() if t.dsa_signed_at else None,
                    "current": t.id == p.tenant_id})
    return out


class TenantIn(BaseModel):
    id: str = Field(..., pattern=r"^[a-z0-9-]{3,40}$")
    name: str = Field(..., max_length=120)
    country: str = Field("BW", min_length=2, max_length=2)


@app.post("/api/admin/tenants")
def create_tenant(body: TenantIn, p: Principal = Depends(require("admin")), db: Session = Depends(get_db)):
    if db.get(Tenant, body.id):
        raise HTTPException(409, "Tenant id already exists.")
    db.add(Tenant(id=body.id, name=body.name, country=body.country.upper(), is_demo=False, retention_days=365))
    db.add(DataSource(tenant_id=body.id, name="Agent check-in and hold events API", kind="api_push",
                      status="awaiting_dsa", notes="Disabled until a data-sharing agreement is recorded."))
    db.commit()
    return {"ok": True}


@app.get("/api/admin/users")
def admin_users(p: Principal = Depends(require("admin")), db: Session = Depends(get_db)):
    return [{"id": u.id, "name": u.name, "email": u.email, "role": u.role, "role_label": ROLE_LABELS[u.role],
             "scope_city": u.scope_city, "active": u.active}
            for u in db.execute(select(User).where(User.tenant_id == p.tenant_id)).scalars()]


class UserPatch(BaseModel):
    role: Literal["ops_lead", "data_team", "area_manager", "admin"] | None = None
    scope_city: str | None = None
    active: bool | None = None


@app.patch("/api/admin/users/{user_id}")
def patch_user(user_id: str, body: UserPatch, p: Principal = Depends(require("admin")), db: Session = Depends(get_db)):
    u = db.get(User, user_id)
    if not u or u.tenant_id != p.tenant_id:
        raise HTTPException(404, "User not found.")
    if body.role:
        u.role = body.role
    if body.scope_city is not None:
        u.scope_city = body.scope_city or None
    if body.active is not None:
        u.active = body.active
    db.commit()
    return {"ok": True, "roles": ROLES}


@app.get("/api/admin/data-sources")
def data_sources(p: Principal = Depends(require("admin")), db: Session = Depends(get_db)):
    return [{"id": d.id, "name": d.name, "kind": d.kind, "status": d.status, "rows": d.rows, "notes": d.notes,
             "last_sync_at": d.last_sync_at.isoformat(timespec="minutes") if d.last_sync_at else None}
            for d in db.execute(select(DataSource).where(DataSource.tenant_id == p.tenant_id)).scalars()]


@app.get("/api/admin/api-keys")
def api_keys(p: Principal = Depends(require("admin")), db: Session = Depends(get_db)):
    return [{"id": k.id, "name": k.name, "prefix": k.prefix, "scopes": k.scopes, "created_by": k.created_by,
             "created_at": k.created_at.isoformat(timespec="minutes"),
             "revoked_at": k.revoked_at.isoformat(timespec="minutes") if k.revoked_at else None}
            for k in db.execute(select(ApiKey).where(ApiKey.tenant_id == p.tenant_id).order_by(ApiKey.id.desc())).scalars()]


class KeyIn(BaseModel):
    name: str = Field(..., max_length=80)


@app.post("/api/admin/api-keys")
def create_api_key(body: KeyIn, p: Principal = Depends(require("admin")), db: Session = Depends(get_db)):
    raw, prefix, h = new_api_key()
    db.add(ApiKey(tenant_id=p.tenant_id, name=body.name, prefix=prefix, key_hash=h, created_by=p.name))
    db.commit()
    return {"key": raw, "prefix": prefix, "note": "Copy this key now. Only its hash is stored."}


@app.delete("/api/admin/api-keys/{key_id}")
def revoke_api_key(key_id: int, p: Principal = Depends(require("admin")), db: Session = Depends(get_db)):
    k = db.get(ApiKey, key_id)
    if not k or k.tenant_id != p.tenant_id:
        raise HTTPException(404, "Key not found.")
    k.revoked_at = utcnow()
    db.commit()
    return {"ok": True}


class SettingsIn(BaseModel):
    retention_days: int | None = Field(None, ge=30, le=3650)
    dsa_reference: str | None = Field(None, max_length=120)


@app.patch("/api/admin/settings")
def patch_settings(body: SettingsIn, p: Principal = Depends(require("admin")), db: Session = Depends(get_db)):
    t = tenant_of(db, p)
    if body.retention_days is not None:
        t.retention_days = body.retention_days
    if body.dsa_reference is not None:
        t.dsa_reference = body.dsa_reference or None
        t.dsa_signed_at = utcnow() if body.dsa_reference else None
        for ds in db.execute(select(DataSource).where(DataSource.tenant_id == t.id, DataSource.kind == "api_push")).scalars():
            ds.status = "active" if body.dsa_reference else "awaiting_dsa"
    db.commit()
    return {"ok": True}


@app.post("/api/admin/retention/purge")
def purge(dry_run: bool = True, p: Principal = Depends(require("admin")), db: Session = Depends(get_db)):
    """Delete events, requests and access logs older than the tenant's retention period."""
    t = tenant_of(db, p)
    cutoff = context.as_of(db, t.id) - timedelta(days=t.retention_days)
    agent_ids = select(Agent.id).where(Agent.tenant_id == t.id).scalar_subquery()
    n_ev = db.execute(select(func.count(Event.id)).where(Event.agent_id.in_(agent_ids), Event.ts < cutoff)).scalar()
    n_rq = db.execute(select(func.count(Req.id)).where(Req.tenant_id == t.id, Req.ts < cutoff)).scalar()
    n_log = db.execute(select(func.count(AccessLog.id)).where(AccessLog.tenant_id == t.id, AccessLog.ts < cutoff)).scalar()
    if not dry_run:
        db.execute(delete(Event).where(Event.agent_id.in_(agent_ids), Event.ts < cutoff))
        db.execute(delete(Req).where(Req.tenant_id == t.id, Req.ts < cutoff))
        db.execute(delete(AccessLog).where(AccessLog.tenant_id == t.id, AccessLog.ts < cutoff))
        db.commit()
        context.clear_caches()
    return {"cutoff": cutoff.isoformat(timespec="minutes"), "events": n_ev, "requests": n_rq, "access_log": n_log,
            "dry_run": dry_run}


@app.get("/api/admin/access-log")
def get_access_log(limit: int = Query(200, le=2000), p: Principal = Depends(require("admin")), db: Session = Depends(get_db)):
    rows = db.execute(select(AccessLog).where(AccessLog.tenant_id == p.tenant_id)
                      .order_by(AccessLog.id.desc()).limit(limit)).scalars().all()
    return [{"ts": r.ts.isoformat(timespec="seconds"), "user_id": r.user_id, "role": r.role, "method": r.method,
             "path": r.path, "status": r.status} for r in rows]


@app.get("/api/admin/data-quality")
def data_quality(p: Principal = Depends(require("view")), db: Session = Depends(get_db)):
    now = context.as_of(db, p.tenant_id)
    start = now - timedelta(days=14)
    rows = db.execute(select(func.date(Event.ts), Event.type, func.count(Event.id))
                      .join(Agent, Agent.id == Event.agent_id)
                      .where(Agent.tenant_id == p.tenant_id, Event.ts > start, Event.ts <= now)
                      .group_by(func.date(Event.ts), Event.type)).all()
    by_day: dict = {}
    for d, typ, n in rows:
        by_day.setdefault(str(d), {"date": str(d)})[typ] = n
    last_ck = dict(db.execute(select(Event.agent_id, func.max(Event.ts)).join(Agent, Agent.id == Event.agent_id)
                              .where(Agent.tenant_id == p.tenant_id, Event.type.in_(("checkin_cash", "checkin_no_cash")),
                                     Event.ts <= now).group_by(Event.agent_id)).all())
    live = db.execute(select(Agent).where(Agent.tenant_id == p.tenant_id, Agent.status == "live")).scalars().all()
    stale = []
    for a in live:
        t = last_ck.get(a.id)
        hrs = (now - t).total_seconds() / 3600 if t else None
        if hrs is None or hrs > 48:
            stale.append({"id": a.id, "name": a.name, "city": a.city, "hours": round(hrs, 1) if hrs else None})
    missing_amount = db.execute(select(func.count(Event.id)).join(Agent, Agent.id == Event.agent_id).where(
        Agent.tenant_id == p.tenant_id, Event.type.in_(("hold_completed", "hold_failed")), Event.amount.is_(None))).scalar()
    unscored = db.execute(select(func.count(Prediction.id)).outerjoin(Outcome, Outcome.prediction_id == Prediction.id)
                          .where(Prediction.tenant_id == p.tenant_id, Outcome.prediction_id.is_(None))).scalar()
    return {"daily": sorted(by_day.values(), key=lambda r: r["date"]),
            "stale_agents": sorted(stale, key=lambda s: -(s["hours"] or 1e9)),
            "checks": [
                {"name": "Hold events without amount", "value": missing_amount, "ok": missing_amount == 0},
                {"name": "Live agents without a check-in in 48 h", "value": len(stale), "ok": len(stale) <= len(live) * 0.1},
                {"name": "Predictions awaiting an outcome", "value": unscored, "ok": True},
                {"name": "Customer identifiers stored raw", "value": 0, "ok": True},
            ]}


# ======================================================================= export ================
EXPORTS = {
    "agents": ("view", lambda db, p: [{"id": a.id, "name": a.name, "area": a.area, "city": a.city, "lat": a.lat,
                                       "lng": a.lng, "float_band": a.float_band, "status": a.status}
                                      for a in db.execute(select(Agent).where(Agent.tenant_id == p.tenant_id,
                                                          *([Agent.city == p.scope_city] if p.scope_city else []))).scalars()]),
    "alerts": ("export", lambda db, p: [{"id": a.id, "ts": a.ts, "agent_id": a.agent_id, "severity": a.severity,
                                         "status": a.status, "suggested_action": a.suggested_action, "reason": a.reason,
                                         "actioned_by": a.actioned_by, "updated_at": a.updated_at}
                                        for a in db.execute(select(Alert).where(Alert.tenant_id == p.tenant_id)).scalars()]),
    "audit": ("export", lambda db, p: [{"id": e.id, "ts": e.ts, "alert_id": e.alert_id, "actor": e.actor,
                                        "from": e.from_status, "to": e.to_status, "note": e.note}
                                       for e in db.execute(select(AlertEvent).join(Alert, Alert.id == AlertEvent.alert_id)
                                                           .where(Alert.tenant_id == p.tenant_id)
                                                           .order_by(AlertEvent.id)).scalars()]),
    "forecast": ("export", lambda db, p: [{"agent_id": a["id"], "name": a["name"], "city": a["city"], "area": a["area"],
                                           **{f"p_{h}_P{amt}": a["p"][h][amt] for h in a["p"] for amt in a["p"][h]}}
                                          for a in network_forecast(db, p.tenant_id)["agents"]]),
    "model_runs": ("export", lambda db, p: [metrics.run_summary(r) for r in
                                            db.execute(select(ModelRun).where(ModelRun.tenant_id == p.tenant_id)).scalars()]),
    "access_log": ("admin", lambda db, p: [{"ts": r.ts, "user_id": r.user_id, "role": r.role, "method": r.method,
                                            "path": r.path, "status": r.status}
                                           for r in db.execute(select(AccessLog).where(AccessLog.tenant_id == p.tenant_id)
                                                               .order_by(AccessLog.id)).scalars()]),
}


@app.get("/api/export/{dataset}.csv")
def export(dataset: str, p: Principal = Depends(current_principal), db: Session = Depends(get_db)):
    if dataset not in EXPORTS:
        raise HTTPException(404, "Unknown dataset.")
    perm, fn = EXPORTS[dataset]
    if not p.can(perm):
        raise HTTPException(403, "Your role cannot export this dataset.")
    rows = fn(db, p)
    buf = io.StringIO()
    t = tenant_of(db, p)
    if t.is_demo:
        buf.write("# DEMO DATA: synthetic records generated for demonstration. Not reKwano results.\n")
    if rows:
        w = csv.DictWriter(buf, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)
    stamp = time.strftime("%Y%m%d")
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": f'attachment; filename="rekwano_{dataset}_{stamp}.csv"'})


# ======================================================================= saved views ===========
class ViewIn(BaseModel):
    name: str = Field(..., max_length=80)
    path: str = Field(..., max_length=120)
    filters: dict


@app.get("/api/views")
def list_views(p: Principal = Depends(current_principal), db: Session = Depends(get_db)):
    return [{"id": v.id, "name": v.name, "path": v.path, "filters": v.filters}
            for v in db.execute(select(SavedView).where(SavedView.tenant_id == p.tenant_id,
                                                        SavedView.user_id == p.user_id).order_by(SavedView.id)).scalars()]


@app.post("/api/views")
def create_view(body: ViewIn, p: Principal = Depends(current_principal), db: Session = Depends(get_db)):
    v = SavedView(tenant_id=p.tenant_id, user_id=p.user_id, name=body.name, path=body.path, filters=body.filters)
    db.add(v)
    db.commit()
    return {"id": v.id}


@app.delete("/api/views/{view_id}")
def delete_view(view_id: int, p: Principal = Depends(current_principal), db: Session = Depends(get_db)):
    v = db.get(SavedView, view_id)
    if not v or v.user_id != p.user_id or v.tenant_id != p.tenant_id:
        raise HTTPException(404, "View not found.")
    db.delete(v)
    db.commit()
    return {"ok": True}


# ======================================================================= live feed & embed =====
@app.get("/api/stream")
async def stream(p: Principal = Depends(require("view"))):
    return StreamingResponse(livefeed.subscribe(p.tenant_id), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.get("/api/embed/nearby")
def embed_nearby(lat: float, lng: float, amount: int = 200, p: Principal = Depends(require("view")),
                 db: Session = Depends(get_db)):
    """Compact customer-facing view for embedding in a super-app. Status tiers only."""
    if not settings.flag_maxit_embed:
        raise HTTPException(404, "Embed view is switched off.")
    from .world import km_between

    fc = network_forecast(db, p.tenant_id)["agents"]
    near = sorted(fc, key=lambda a: km_between(lat, lng, a["lat"], a["lng"]))[:8]
    out = [{"id": a["id"], "name": a["name"], "area": a["area"], "km": round(km_between(lat, lng, a["lat"], a["lng"]), 1),
            "tier": tier(a["p"]["1h"][str(amount)])} for a in near]
    order = {"strong": 0, "likely": 1, "unsure": 2, "unlikely": 3}
    out.sort(key=lambda r: (order[r["tier"]], r["km"]))
    return {"amount": amount, "agents": out[:5]}
