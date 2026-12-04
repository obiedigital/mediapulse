"""Feature generation, shared by training, backtest, forecasting and the request log.

All features for a query (agent, time t, amount) use only events strictly before t.
"""
from __future__ import annotations

from bisect import bisect_left
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import datetime, timedelta

import numpy as np
import pandas as pd

from .world import FLOAT_CODE, is_payday_window

EPOCH = datetime(2020, 1, 1)
CHECKIN_CAP_H = 72.0
HOLD_WINDOW_H = 30 * 24.0
QUEUE_WINDOW_H = 3.0

FEATURES = [
    "hours_since_checkin", "last_checkin_status", "hold_rate_30d", "holds_30d",
    "queue_load_3h", "hour", "weekday", "payday_window", "amount", "float_band",
]

# How raw features roll up into the driver groups shown in the UI.
FEATURE_GROUPS = {
    "Last check-in": ["hours_since_checkin", "last_checkin_status"],
    "Hold history": ["hold_rate_30d", "holds_30d"],
    "Queue load": ["queue_load_3h"],
    "Time of day": ["hour"],
    "Weekday": ["weekday"],
    "Payday window": ["payday_window"],
    "Amount": ["amount"],
    "Float band": ["float_band"],
}


def to_hours(ts: datetime) -> float:
    return (ts - EPOCH).total_seconds() / 3600.0


def from_hours(h: float) -> datetime:
    return EPOCH + timedelta(hours=float(h))


@dataclass
class _AgentLog:
    float_band: int
    ck_t: list[float] = field(default_factory=list)
    ck_s: list[int] = field(default_factory=list)
    hold_t: list[float] = field(default_factory=list)
    hold_cum_ok: list[int] = field(default_factory=lambda: [0])  # prefix sums, len = n+1
    hold_cum_n: list[int] = field(default_factory=lambda: [0])
    done_t: list[float] = field(default_factory=list)  # completed holds only (queue load)


class FeatureBuilder:
    """Per-agent sorted event logs with O(log n) point-in-time feature lookups.

    Events must be appended in time order per agent (use `from_events` for unsorted input).
    """

    def __init__(self, agent_float_bands: dict[str, str]):
        self.logs = {aid: _AgentLog(FLOAT_CODE[band]) for aid, band in agent_float_bands.items()}

    @classmethod
    def from_events(cls, agent_float_bands: dict[str, str],
                    events: Iterable[tuple[str, datetime, str]]) -> "FeatureBuilder":
        fb = cls(agent_float_bands)
        for aid, ts, typ in sorted(events, key=lambda e: e[1]):
            fb.add(aid, ts, typ)
        return fb

    def add(self, agent_id: str, ts: datetime, typ: str) -> None:
        log = self.logs.get(agent_id)
        if log is None:
            return
        t = to_hours(ts)
        if typ in ("checkin_cash", "checkin_no_cash"):
            log.ck_t.append(t)
            log.ck_s.append(1 if typ == "checkin_cash" else 0)
        elif typ in ("hold_completed", "hold_failed"):
            ok = typ == "hold_completed"
            log.hold_t.append(t)
            log.hold_cum_ok.append(log.hold_cum_ok[-1] + int(ok))
            log.hold_cum_n.append(log.hold_cum_n[-1] + 1)
            if ok:
                log.done_t.append(t)

    def row(self, agent_id: str, ts: datetime, amount: int) -> dict:
        log = self.logs[agent_id]
        t = to_hours(ts)
        i = bisect_left(log.ck_t, t)
        if i > 0 and t - log.ck_t[i - 1] <= CHECKIN_CAP_H:
            hsc, status = t - log.ck_t[i - 1], log.ck_s[i - 1]
        else:
            hsc, status = CHECKIN_CAP_H, -1
        j = bisect_left(log.hold_t, t)
        j0 = bisect_left(log.hold_t, t - HOLD_WINDOW_H)
        n = log.hold_cum_n[j] - log.hold_cum_n[j0]
        ok = log.hold_cum_ok[j] - log.hold_cum_ok[j0]
        q = bisect_left(log.done_t, t) - bisect_left(log.done_t, t - QUEUE_WINDOW_H)
        return {
            "hours_since_checkin": round(hsc, 3),
            "last_checkin_status": status,
            "hold_rate_30d": (ok + 1) / (n + 2),
            "holds_30d": n,
            "queue_load_3h": q,
            "hour": ts.hour + ts.minute / 60,
            "weekday": ts.weekday(),
            "payday_window": int(is_payday_window(ts)),
            "amount": amount,
            "float_band": log.float_band,
        }

    def frame(self, queries: Iterable[tuple[str, datetime, int]]) -> pd.DataFrame:
        rows = [self.row(a, ts, amt) for a, ts, amt in queries]
        return pd.DataFrame(rows, columns=FEATURES).astype(float)


def baseline_prediction(features: pd.DataFrame | dict) -> np.ndarray | int:
    """The 'last check-in' rule: predict cash if the newest check-in (within 72h) said cash."""
    if isinstance(features, dict):
        return int(features["last_checkin_status"] == 1)
    return (features["last_checkin_status"].to_numpy() == 1).astype(int)
