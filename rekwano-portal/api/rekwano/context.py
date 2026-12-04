"""Per-tenant runtime context: demo clock, deployed model and a cached feature builder."""
from __future__ import annotations

import threading
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import engine as eng
from .features import FeatureBuilder
from .models import Agent, Event, Meta

_lock = threading.Lock()
_builder_cache: dict[tuple, FeatureBuilder] = {}


def get_meta(db: Session, tenant_id: str, key: str, default: str | None = None) -> str | None:
    row = db.get(Meta, (tenant_id, key))
    return row.value if row else default


def set_meta(db: Session, tenant_id: str, key: str, value: str) -> None:
    row = db.get(Meta, (tenant_id, key))
    if row:
        row.value = value
    else:
        db.add(Meta(tenant_id=tenant_id, key=key, value=value))


def as_of(db: Session, tenant_id: str) -> datetime:
    v = get_meta(db, tenant_id, "as_of")
    return datetime.fromisoformat(v) if v else datetime.now().replace(second=0, microsecond=0)


def deployed_model(db: Session, tenant_id: str) -> eng.TrainedModel:
    version = get_meta(db, tenant_id, "deployed_model", "v1.2")
    return eng.load_model(tenant_id, version)


def data_version(db: Session, tenant_id: str) -> int:
    q = select(func.max(Event.id)).join(Agent, Agent.id == Event.agent_id).where(Agent.tenant_id == tenant_id)
    return int(db.execute(q).scalar() or 0)


def builder(db: Session, tenant_id: str, at: datetime) -> FeatureBuilder:
    """Feature builder holding the events that can affect features at or before `at`."""
    key = (tenant_id, at.isoformat(), data_version(db, tenant_id))
    with _lock:
        if key in _builder_cache:
            return _builder_cache[key]
    bands = dict(db.execute(select(Agent.id, Agent.float_band).where(Agent.tenant_id == tenant_id)).all())
    rows = db.execute(
        select(Event.agent_id, Event.ts, Event.type)
        .join(Agent, Agent.id == Event.agent_id)
        .where(Agent.tenant_id == tenant_id, Event.ts >= at - timedelta(days=31), Event.ts <= at)
        .order_by(Event.ts)
    ).all()
    fb = FeatureBuilder(bands)
    for aid, ts, typ in rows:
        fb.add(aid, ts, typ)
    with _lock:
        if len(_builder_cache) > 8:
            _builder_cache.clear()
        _builder_cache[key] = fb
    return fb


def clear_caches() -> None:
    with _lock:
        _builder_cache.clear()
    from . import forecast

    forecast.clear_cache()
