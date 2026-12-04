"""ORM tables. Mirrors the brief's minimum data model, plus workflow, audit and admin tables.

Privacy: customer identifiers are stored only as salted hashes. No balances, PINs or wallet
contents exist anywhere in this schema; agent cash is represented only as status tiers and
probabilities.
"""
from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import (
    JSON, Boolean, DateTime, Float, ForeignKey, Index, Integer, String, Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


def utcnow() -> datetime:
    """Naive UTC timestamp (the database stores naive datetimes)."""
    return datetime.now(UTC).replace(tzinfo=None)


class Tenant(Base):
    __tablename__ = "tenants"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    country: Mapped[str] = mapped_column(String(2), default="BW")
    is_demo: Mapped[bool] = mapped_column(Boolean, default=True)
    retention_days: Mapped[int] = mapped_column(Integer, default=365)
    # A data-sharing agreement must be recorded before any non-demo data is loaded.
    dsa_reference: Mapped[str | None] = mapped_column(String(120), nullable=True)
    dsa_signed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(200))
    role: Mapped[str] = mapped_column(String(32))  # ops_lead | data_team | area_manager | admin
    scope_city: Mapped[str | None] = mapped_column(String(40), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class Agent(Base):
    __tablename__ = "agents"
    id: Mapped[str] = mapped_column(String(20), primary_key=True)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    area: Mapped[str] = mapped_column(String(80), index=True)
    city: Mapped[str] = mapped_column(String(40), index=True)
    lat: Mapped[float] = mapped_column(Float)
    lng: Mapped[float] = mapped_column(Float)
    float_band: Mapped[str] = mapped_column(String(8))  # low | mid | high
    status: Mapped[str] = mapped_column(String(16), default="live")  # live | paused | offboarded


class Event(Base):
    __tablename__ = "events"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    agent_id: Mapped[str] = mapped_column(ForeignKey("agents.id"), index=True)
    ts: Mapped[datetime] = mapped_column(DateTime, index=True)
    type: Mapped[str] = mapped_column(String(20))  # checkin_cash|checkin_no_cash|hold_completed|hold_failed
    amount: Mapped[int | None] = mapped_column(Integer, nullable=True)
    customer_hash: Mapped[str | None] = mapped_column(String(16), nullable=True, index=True)
    request_id: Mapped[int | None] = mapped_column(Integer, nullable=True)

    __table_args__ = (Index("ix_events_agent_ts", "agent_id", "ts"),)


class Request(Base):
    """A customer cash-out request and how it was routed.

    `engine_*` is the agent the engine recommended; `rule_*` is the counterfactual pick of the
    "newest cash check-in" baseline. Outcomes for the routed agent come from events; outcomes for
    the counterfactual are simulated and are always labelled as such.
    """

    __tablename__ = "requests"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    ts: Mapped[datetime] = mapped_column(DateTime, index=True)
    city: Mapped[str] = mapped_column(String(40), index=True)
    area: Mapped[str] = mapped_column(String(80))
    amount: Mapped[int] = mapped_column(Integer)
    customer_hash: Mapped[str] = mapped_column(String(16), index=True)
    routed_by: Mapped[str] = mapped_column(String(10))  # rule | engine
    routed_agent_id: Mapped[str] = mapped_column(ForeignKey("agents.id"))
    routed_ok: Mapped[bool] = mapped_column(Boolean)
    engine_agent_id: Mapped[str | None] = mapped_column(String(20), nullable=True)
    engine_p: Mapped[float | None] = mapped_column(Float, nullable=True)
    rule_agent_id: Mapped[str | None] = mapped_column(String(20), nullable=True)
    engine_ok: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    rule_ok: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    source: Mapped[str] = mapped_column(String(10), default="simulated")  # simulated | observed


class Prediction(Base):
    __tablename__ = "predictions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[str] = mapped_column(String(40), index=True)
    ts: Mapped[datetime] = mapped_column(DateTime, index=True)
    agent_id: Mapped[str] = mapped_column(ForeignKey("agents.id"), index=True)
    amount: Mapped[int] = mapped_column(Integer)
    p_cash: Mapped[float] = mapped_column(Float)
    features_json: Mapped[dict] = mapped_column(JSON)
    model_version: Mapped[str] = mapped_column(String(20))
    request_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    source: Mapped[str] = mapped_column(String(10), default="simulated")


class Outcome(Base):
    __tablename__ = "outcomes"
    prediction_id: Mapped[int] = mapped_column(ForeignKey("predictions.id"), primary_key=True)
    success: Mapped[bool] = mapped_column(Boolean)
    ts: Mapped[datetime] = mapped_column(DateTime)


class Alert(Base):
    __tablename__ = "alerts"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[str] = mapped_column(String(40), index=True)
    agent_id: Mapped[str] = mapped_column(ForeignKey("agents.id"), index=True)
    ts: Mapped[datetime] = mapped_column(DateTime, index=True)
    severity: Mapped[str] = mapped_column(String(10))  # critical | high | medium
    reason: Mapped[str] = mapped_column(Text)
    suggested_action: Mapped[str] = mapped_column(String(20))  # float_topup | rebalance | notify_agent
    action_detail: Mapped[str] = mapped_column(Text, default="")
    risk_score: Mapped[float] = mapped_column(Float, default=0.0)
    status: Mapped[str] = mapped_column(String(10), default="open")  # open | actioned | resolved
    actioned_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    source: Mapped[str] = mapped_column(String(10), default="projected")


class AlertEvent(Base):
    """Append-only audit trail for the alert workflow."""

    __tablename__ = "alert_events"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    alert_id: Mapped[int] = mapped_column(ForeignKey("alerts.id"), index=True)
    ts: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    actor: Mapped[str] = mapped_column(String(120))
    from_status: Mapped[str | None] = mapped_column(String(10), nullable=True)
    to_status: Mapped[str] = mapped_column(String(10))
    note: Mapped[str] = mapped_column(Text, default="")


class ModelRun(Base):
    __tablename__ = "model_runs"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[str] = mapped_column(String(40), index=True)
    ts: Mapped[datetime] = mapped_column(DateTime)
    version: Mapped[str] = mapped_column(String(20))
    accuracy: Mapped[float] = mapped_column(Float)
    baseline_accuracy: Mapped[float] = mapped_column(Float)
    n_test: Mapped[int] = mapped_column(Integer)
    notes: Mapped[str] = mapped_column(Text, default="")
    source: Mapped[str] = mapped_column(String(10), default="simulated")  # simulated | measured
    kind: Mapped[str] = mapped_column(String(12), default="training")  # training | import
    deployed: Mapped[bool] = mapped_column(Boolean, default=False)
    meta_json: Mapped[dict] = mapped_column(JSON, default=dict)


class BacktestRow(Base):
    """Test-set rows behind a model run (seeded backtest or uploaded CSV)."""

    __tablename__ = "backtest_rows"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("model_runs.id"), index=True)
    ts: Mapped[datetime] = mapped_column(DateTime)
    agent_id: Mapped[str | None] = mapped_column(String(40), nullable=True)
    amount: Mapped[int | None] = mapped_column(Integer, nullable=True)
    y: Mapped[int] = mapped_column(Integer)
    p_engine: Mapped[float] = mapped_column(Float)
    p_baseline: Mapped[float] = mapped_column(Float)


class AccessLog(Base):
    __tablename__ = "access_log"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ts: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    tenant_id: Mapped[str | None] = mapped_column(String(40), nullable=True)
    user_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    role: Mapped[str | None] = mapped_column(String(32), nullable=True)
    method: Mapped[str] = mapped_column(String(8))
    path: Mapped[str] = mapped_column(String(300))
    status: Mapped[int] = mapped_column(Integer)


class ApiKey(Base):
    __tablename__ = "api_keys"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[str] = mapped_column(String(40), index=True)
    name: Mapped[str] = mapped_column(String(80))
    prefix: Mapped[str] = mapped_column(String(12))
    key_hash: Mapped[str] = mapped_column(String(64))
    scopes: Mapped[str] = mapped_column(String(200), default="events:write")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    created_by: Mapped[str] = mapped_column(String(120))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class DataSource(Base):
    __tablename__ = "data_sources"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[str] = mapped_column(String(40), index=True)
    name: Mapped[str] = mapped_column(String(120))
    kind: Mapped[str] = mapped_column(String(20))  # seed | csv | api_push
    status: Mapped[str] = mapped_column(String(20), default="active")
    last_sync_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    rows: Mapped[int] = mapped_column(Integer, default=0)
    notes: Mapped[str] = mapped_column(Text, default="")


class SavedView(Base):
    __tablename__ = "saved_views"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tenant_id: Mapped[str] = mapped_column(String(40), index=True)
    user_id: Mapped[str] = mapped_column(String(64), index=True)
    name: Mapped[str] = mapped_column(String(80))
    path: Mapped[str] = mapped_column(String(120))
    filters: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Meta(Base):
    """Key/value settings per tenant, e.g. the demo clock (`as_of`)."""

    __tablename__ = "meta"
    tenant_id: Mapped[str] = mapped_column(String(40), primary_key=True)
    key: Mapped[str] = mapped_column(String(40), primary_key=True)
    value: Mapped[str] = mapped_column(Text)
