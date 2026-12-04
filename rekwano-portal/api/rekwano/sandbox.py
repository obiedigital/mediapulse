"""Simulation sandbox: a faithful Python port of the original single-file reKwano simulation.

Twelve schematic demo agents per city, an additive logistic score with five drivers, a
"newest cash check-in" baseline and a learning loop that updates each agent's hold history.
State lives in memory per sandbox session. Everything here is DEMO DATA.
"""
from __future__ import annotations

import math
import secrets
import threading
import time
from dataclasses import dataclass, field

M32 = 0xFFFFFFFF


def _imul(a: int, b: int) -> int:
    return ((a & M32) * (b & M32)) & M32


class Mulberry32:
    """Same generator as the JS simulation, so a given seed replays the same sequence."""

    def __init__(self, seed: int):
        self.s = seed & M32

    def __call__(self) -> float:
        self.s = (self.s + 0x6D2B79F5) & M32
        t = self.s
        t = _imul(t ^ (t >> 15), t | 1)
        t ^= (t + _imul(t ^ (t >> 7), t | 61)) & M32
        return ((t ^ (t >> 14)) & M32) / 4294967296


CITY = {
    "gab": {"name": "Gaborone", "origin": {"x": 47, "y": 41, "label": "You"},
            "note": "Twelve demo agents across Gaborone. Distances are indicative.",
            "agents": [["Main Mall", "CBD", 46, 30, .82, 12], ["Block 8", "Block 8", 64, 22, .78, 9],
                       ["Broadhurst", "Broadhurst", 58, 12, .55, 6], ["Phase 2", "Phase 2", 30, 22, .7, 8],
                       ["Village", "Gaborone Village", 70, 38, .48, 5], ["Block 6", "Block 6", 56, 48, .88, 14],
                       ["Gaborone West", "Gaborone West", 20, 40, .62, 7], ["Tlokweng", "Tlokweng", 86, 34, .5, 5],
                       ["Mogoditshane", "Mogoditshane", 12, 24, .74, 8], ["Phakalane", "Phakalane", 74, 6, .66, 6],
                       ["Extension 12", "Extension 12", 40, 52, .4, 4], ["Game City", "Game City", 38, 10, .9, 16]]},
    "fra": {"name": "Francistown", "origin": {"x": 46, "y": 40, "label": "You"},
            "note": "Twelve demo agents across Francistown. Distances are indicative.",
            "agents": [["Blue Town", "Blue Town", 54, 28, .8, 11], ["Monarch", "Monarch", 68, 40, .7, 8],
                       ["Satellite", "Satellite", 34, 24, .58, 6], ["Area W", "Area W", 24, 40, .74, 8],
                       ["Somerset", "Somerset East", 64, 14, .6, 6], ["Phase 4", "Phase 4", 42, 50, .46, 4],
                       ["Tati Siding", "Tati Siding", 84, 22, .42, 4], ["Donga", "Donga", 14, 26, .52, 5],
                       ["Gerald Estates", "Gerald Estates", 76, 52, .66, 6], ["Nyangabgwe", "Nyangabgwe", 26, 12, .84, 13],
                       ["Aerodrome", "Aerodrome", 56, 8, .9, 15], ["Tonota Road", "Tonota Road", 10, 50, .38, 3]]},
}
BIAS = 0.55


def peak(h: int) -> bool:
    return 12 <= h <= 14 or h >= 17


def fmt_age(m: int) -> str:
    return f"{m} min" if m < 60 else f"{round(m / 6) / 10:g} h"


@dataclass
class Ctx:
    amt: int = 200
    day: int = 4
    hour: int = 15
    payday: bool = True


def true_p(a: dict, c: Ctx) -> float:
    p = a["stock"] - (0.2 if c.payday else 0) - (0.12 if peak(c.hour) else 0)
    p -= 0.1 * (10 / a["float"]) if c.amt >= 500 else 0
    p -= 0.12 * (10 / a["float"]) if c.amt >= 1000 else 0
    if c.day >= 5:
        p -= 0.05
    return max(0.04, min(0.97, p))


def features(a: dict, c: Ctx) -> list[tuple[str, float, str]]:
    """The five drivers of the sandbox score, each as (name, contribution, explanation)."""
    h = (a["ok"] + 0.4 * a["cok"] + 0.5) / (a["ok"] + a["fail"] + 0.4 * (a["cok"] + a["cfail"]) + 1)
    hist = math.log(h / (1 - h))
    ck = 0.0
    if a["ck"]:
        ck = (1 if a["ck"]["cash"] else -1) * math.exp(-a["ck"]["age"] / 120)
    ck_txt = (('"Cash" ' if a["ck"]["cash"] else '"No cash" ') + fmt_age(a["ck"]["age"]) + " ago") if a["ck"] else "No check-in today"
    return [
        ("Hold history", hist * 1.5, f"{a['ok']} of {a['ok'] + a['fail']} holds completed"),
        ("Last check-in", ck * 1.1, ck_txt),
        ("Payday window", -0.7 if c.payday else 0.0, "Month-end drains cash" if c.payday else "Normal week"),
        ("Time of day", -0.45 if peak(c.hour) else 0.1, "Lunch or evening rush" if peak(c.hour) else "Quieter hour"),
        ("Amount vs float", -(c.amt / 100) * (0.18 / max(0.5, a["float"] / 6)), f"P{c.amt} against typical float"),
    ]


def score(a: dict, c: Ctx) -> tuple[float, list]:
    f = features(a, c)
    z = BIAS + sum(x[1] for x in f)
    return 1 / (1 + math.exp(-z)), f


@dataclass
class Sandbox:
    city: str = "gab"
    seed: int = 20261204
    rng: Mulberry32 = field(init=False)
    agents: list[dict] = field(default_factory=list)
    stats: dict = field(default_factory=dict)
    series: list[dict] = field(default_factory=list)
    log: list[dict] = field(default_factory=list)
    touched: float = field(default_factory=time.time)

    def __post_init__(self):
        self.rng = Mulberry32(self.seed)
        self.reset(self.city)

    def reset(self, city: str) -> None:
        self.city = city if city in CITY else "gab"
        self.agents = [{"id": i, "name": a[0], "area": a[1], "x": a[2], "y": a[3], "stock": a[4], "float": a[5],
                        "ok": 2, "fail": 1, "cok": 0, "cfail": 0, "ck": None}
                       for i, a in enumerate(CITY[self.city]["agents"])]
        self.stats = {"n": 0, "eng": 0, "rule": 0, "save": 0}
        self.series, self.log = [], []

    def _checkins(self) -> None:
        R = self.rng
        for a in self.agents:
            if R() < 0.15:
                a["ck"] = None
                continue
            age = round(5 + R() * R() * 600)
            p_then = max(0.05, min(0.95, a["stock"] - (0.15 if R() < 0.5 else 0)))
            a["ck"] = {"age": age, "cash": R() < p_then}

    def dist(self, a: dict) -> float:
        o = CITY[self.city]["origin"]
        return round(math.hypot(a["x"] - o["x"], a["y"] - o["y"]) * 0.28 * 10) / 10

    def run(self, c: Ctx, record: bool, clock: str = "") -> dict:
        self.touched = time.time()
        self._checkins()
        scored = []
        for a in self.agents:
            p, f = score(a, c)
            scored.append({"a": a, "p": p, "f": f, "tp": true_p(a, c), "u": self.rng()})
        scored.sort(key=lambda s: -s["p"])
        top = scored[0]
        cands = sorted([s for s in scored if s["a"]["ck"] and s["a"]["ck"]["cash"]], key=lambda s: s["a"]["ck"]["age"])
        rule = cands[0] if cands else None
        eng_ok = top["u"] < top["tp"]
        rule_ok = rule["u"] < rule["tp"] if rule else False
        if record:
            self._commit(c, top, rule, eng_ok, rule_ok, clock)
        return {
            "ctx": c.__dict__, "city": {"key": self.city, **{k: v for k, v in CITY[self.city].items() if k != "agents"}},
            "agents": [{k: a[k] for k in ("id", "name", "area", "x", "y")} for a in self.agents],
            "ranked": [{"id": s["a"]["id"], "name": s["a"]["name"], "area": s["a"]["area"], "km": self.dist(s["a"]),
                        "p": round(s["p"], 4), "rank": i + 1,
                        "drivers": [{"name": n, "value": round(v, 4), "detail": d} for n, v, d in s["f"]]}
                       for i, s in enumerate(scored)],
            "top": top["a"]["id"], "rule": rule["a"]["id"] if rule else None,
            "rule_rank": (scored.index(rule) + 1) if rule else None, "rule_p": round(rule["p"], 4) if rule else None,
            "engine_ok": eng_ok, "rule_ok": rule_ok, "recorded": record,
            "stats": self.stats, "series": self.series[-200:], "log": self.log,
        }

    def _commit(self, c, top, rule, eng_ok, rule_ok, clock) -> None:
        s = self.stats
        s["n"] += 1
        s["eng"] += int(eng_ok)
        s["rule"] += int(rule_ok)
        s["save"] += int(eng_ok and not rule_ok)
        for a in self.agents:
            if a["ck"]:
                a["cok" if a["ck"]["cash"] else "cfail"] += 1

        def learn(x, ok):
            x["a"]["ok" if ok else "fail"] += 1

        learn(top, eng_ok)
        if rule and rule["a"] is not top["a"]:
            learn(rule, rule_ok)
        self.series.append({"e": int(eng_ok), "r": int(rule_ok)})
        self.log.insert(0, {"ts": clock, "amount": c.amt, "engine": top["a"]["name"], "engine_p": round(top["p"], 4),
                            "engine_ok": eng_ok, "rule": rule["a"]["name"] if rule else None, "rule_ok": rule_ok})
        self.log = self.log[:40]


_sessions: dict[str, Sandbox] = {}
_lock = threading.Lock()


def get_session(sid: str | None, city: str = "gab") -> tuple[str, Sandbox]:
    with _lock:
        now = time.time()
        for k in [k for k, v in _sessions.items() if now - v.touched > 3600]:
            del _sessions[k]
        if sid and sid in _sessions:
            return sid, _sessions[sid]
        sid = secrets.token_hex(8)
        _sessions[sid] = Sandbox(city=city)
        return sid, _sessions[sid]


def live_scenario(sb: Sandbox) -> Ctx:
    R = sb.rng
    return Ctx(hour=7 + int(R() * 14), day=int(R() * 7), payday=R() < 0.4, amt=[100, 200, 200, 500, 1000][int(R() * 5)])
