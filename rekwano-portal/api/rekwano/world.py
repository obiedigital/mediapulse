"""Synthetic demo world for Gaborone and Francistown.

Everything in here is DEMO DATA. Area names and approximate centre points are public
geography; agents, cash levels and outcomes are generated. The "true" probability of an
agent holding an amount is only known inside the simulation and is never exposed by the API.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime

CITIES = {
    "Gaborone": {
        "center": (-24.6400, 25.9150),
        "areas": {
            "Main Mall": (-24.6545, 25.9086), "Government Enclave": (-24.6585, 25.9125),
            "Block 6": (-24.6445, 25.9000), "Block 8": (-24.6285, 25.9555),
            "Block 9": (-24.6150, 25.9600), "Broadhurst": (-24.6300, 25.9350),
            "Phase 2": (-24.6600, 25.8950), "Gaborone Village": (-24.6680, 25.9330),
            "Gaborone West": (-24.6600, 25.8650), "Tlokweng": (-24.6650, 25.9750),
            "Mogoditshane": (-24.6270, 25.8650), "Phakalane": (-24.5650, 25.9700),
            "Extension 12": (-24.6400, 25.9150), "Game City": (-24.6780, 25.8930),
            "Bontleng": (-24.6620, 25.9180), "Old Naledi": (-24.6800, 25.9150),
            "Airport Junction": (-24.6010, 25.9300), "Kgale View": (-24.6900, 25.8800),
        },
        "n_agents": 90,
    },
    "Francistown": {
        "center": (-21.1700, 27.5000),
        "areas": {
            "Blue Town": (-21.1650, 27.5100), "Monarch": (-21.1500, 27.4950),
            "Satellite": (-21.1900, 27.4800), "Area W": (-21.1750, 27.4950),
            "Somerset East": (-21.1550, 27.5250), "Phase 4": (-21.1850, 27.5000),
            "Tati Siding": (-21.2100, 27.4600), "Donga": (-21.1600, 27.4900),
            "Gerald Estates": (-21.1450, 27.5150), "Nyangabgwe": (-21.1800, 27.5150),
            "Aerodrome": (-21.1550, 27.4800), "Tonota Road": (-21.1300, 27.4900),
            "Kgaphamadi": (-21.1950, 27.5200), "Ntshe": (-21.1400, 27.5050),
        },
        "n_agents": 60,
    },
}

SHOP_TYPES = ["Kiosk", "Tuckshop", "General Dealer", "Phone Shop", "Supermarket",
              "Filling Station", "Pharmacy", "Hair Salon", "Butchery", "Hardware"]
AMOUNTS = [100, 200, 500, 1000]
FLOAT_BANDS = ["low", "mid", "high"]
FLOAT_CODE = {"low": 0, "mid": 1, "high": 2}
OPEN_HOUR, CLOSE_HOUR = 7, 20  # agents trade 07:00 to 20:00


def is_payday_window(ts: datetime) -> bool:
    """Month-end payday window: 25th of the month to the 2nd of the next."""
    return ts.day >= 25 or ts.day <= 2


def km_between(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


@dataclass
class SimAgent:
    id: str
    name: str
    city: str
    area: str
    lat: float
    lng: float
    float_band: str
    base_logit: float
    checkin_rate: float  # expected check-ins per trading day


AMOUNT_K = {"low": 0.55, "mid": 0.32, "high": 0.17}


def true_logit(agent: SimAgent, ts: datetime, amount: int, day_effect: float, queue_load: int) -> float:
    h = ts.hour + ts.minute / 60
    z = agent.base_logit + day_effect
    z -= 0.06 * max(0.0, h - OPEN_HOUR)  # cash drains through the day
    if h < 9:
        z += 0.3
    if 12 <= h < 14:
        z -= 0.4
    if h >= 17:
        z -= 0.55
    if is_payday_window(ts):
        z -= 1.0 if ts.day in (25, 26, 30, 31) else 0.75
    wd = ts.weekday()
    if wd == 5:
        z -= 0.2
    elif wd == 6:
        z -= 0.35
    z -= (amount / 100) ** 0.8 * AMOUNT_K[agent.float_band]
    z -= 0.12 * queue_load
    return z


def true_p(agent: SimAgent, ts: datetime, amount: int, day_effect: float = 0.0, queue_load: int = 0) -> float:
    return 1 / (1 + math.exp(-true_logit(agent, ts, amount, day_effect, queue_load)))
