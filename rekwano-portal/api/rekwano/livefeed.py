"""Live feed for the portal (Server-Sent Events). Uses Redis pub/sub when REDIS_URL is set,
so several API workers share one feed; otherwise an in-process broadcaster."""
from __future__ import annotations

import asyncio
import json
import logging

from .config import settings

log = logging.getLogger(__name__)
_subscribers: set[tuple[str, asyncio.Queue]] = set()
_loop: asyncio.AbstractEventLoop | None = None
_redis = None


def _channel(tenant_id: str) -> str:
    return f"rekwano:feed:{tenant_id}"


def _redis_client():
    global _redis
    if _redis is None and settings.redis_url:
        try:
            import redis

            _redis = redis.Redis.from_url(settings.redis_url)
            _redis.ping()
        except Exception as e:  # noqa: BLE001
            log.warning("Redis unavailable, using in-process feed: %s", e)
            _redis = False
    return _redis or None


def publish(tenant_id: str, kind: str, payload: dict) -> None:
    msg = json.dumps({"kind": kind, **payload}, default=str)
    r = _redis_client()
    if r:
        try:
            r.publish(_channel(tenant_id), msg)
            return
        except Exception as e:  # noqa: BLE001
            log.warning("Redis publish failed: %s", e)
    _fanout(tenant_id, msg)


def _fanout(tenant_id: str, msg: str) -> None:
    for t, q in list(_subscribers):
        if t == tenant_id and _loop:
            _loop.call_soon_threadsafe(q.put_nowait, msg)


async def subscribe(tenant_id: str):
    global _loop
    _loop = asyncio.get_running_loop()
    q: asyncio.Queue = asyncio.Queue(maxsize=100)
    entry = (tenant_id, q)
    _subscribers.add(entry)
    r = _redis_client()
    task = None
    if r:
        import redis.asyncio as aredis

        ar = aredis.Redis.from_url(settings.redis_url)
        ps = ar.pubsub()
        await ps.subscribe(_channel(tenant_id))

        async def pump():
            async for m in ps.listen():
                if m.get("type") == "message":
                    await q.put(m["data"].decode())

        task = asyncio.create_task(pump())
    try:
        yield "event: hello\ndata: {}\n\n"
        while True:
            try:
                msg = await asyncio.wait_for(q.get(), timeout=20)
                yield f"data: {msg}\n\n"
            except asyncio.TimeoutError:
                yield ": keep-alive\n\n"
    finally:
        _subscribers.discard(entry)
        if task:
            task.cancel()
