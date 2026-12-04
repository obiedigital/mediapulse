import numpy as np
import pandas as pd

from rekwano import engine as eng
from rekwano import sandbox
from rekwano.features import FEATURE_GROUPS, FEATURES


def synthetic(n=4000, seed=1):
    r = np.random.default_rng(seed)
    X = pd.DataFrame({
        "hours_since_checkin": r.uniform(0, 72, n), "last_checkin_status": r.choice([-1, 0, 1], n),
        "hold_rate_30d": r.uniform(0.2, 0.95, n), "holds_30d": r.integers(0, 80, n),
        "queue_load_3h": r.integers(0, 6, n), "hour": r.uniform(7, 20, n), "weekday": r.integers(0, 7, n),
        "payday_window": r.integers(0, 2, n), "amount": r.choice([100, 200, 500, 1000], n),
        "float_band": r.integers(0, 3, n),
    })[FEATURES].astype(float)
    z = (2.5 * (X["hold_rate_30d"] - 0.5) + 0.8 * X["last_checkin_status"] - 0.9 * X["payday_window"]
         - X["amount"] / 600 + 0.4 * X["float_band"] + 0.6)
    y = (r.random(n) < 1 / (1 + np.exp(-z))).astype(int)
    return X, y.to_numpy()


def test_train_beats_baseline_and_is_calibrated():
    X, y = synthetic()
    m = eng.train(X.iloc[:3000], y[:3000], "t1")
    res = eng.evaluate(m, X.iloc[3000:], y[3000:])
    assert res["accuracy"] > res["baseline_accuracy"]
    p = res["p"]
    assert ((p >= 0.01) & (p <= 0.99)).all()
    # calibration: mean predicted close to observed rate
    assert abs(p.mean() - y[3000:].mean()) < 0.05


def test_contributions_cover_every_driver_and_sum_to_raw_logit():
    X, y = synthetic(1500)
    m = eng.train(X, y, "t2")
    c = m.contributions(X.iloc[:5])
    raw = m.raw_proba(X.iloc[:5])
    for row, pr in zip(c, raw):
        assert set(FEATURE_GROUPS) | {"_base"} == set(row)
        logit = sum(row.values())
        assert abs(1 / (1 + np.exp(-logit)) - pr) < 1e-6


def test_model_json_roundtrip_gives_identical_predictions():
    X, y = synthetic(1500)
    m = eng.train(X, y, "t3")
    m2 = eng.TrainedModel.from_json(m.to_json())
    assert np.allclose(m.predict_proba(X), m2.predict_proba(X))
    assert np.allclose(m.predict_proba(X.to_numpy()), m.predict_proba(X))


def test_psi_detects_shift():
    X, y = synthetic(3000)
    m = eng.train(X, y, "t4")
    same = eng.psi(m.reference["hold_rate_30d"], X["hold_rate_30d"].to_numpy())
    shifted = eng.psi(m.reference["hold_rate_30d"], X["hold_rate_30d"].to_numpy() * 0.5)
    assert same < 0.02 < 0.25 < shifted


def test_tiers():
    assert [eng.tier(p) for p in (0.9, 0.7, 0.5, 0.1)] == ["strong", "likely", "unsure", "unlikely"]


# ---- sandbox port of the original simulation --------------------------------------------
def test_mulberry32_matches_javascript():
    r = sandbox.Mulberry32(20261204)
    js = [0.4829531970899552, 0.6374676111154258, 0.3480414592195302, 0.1213593422435224, 0.4434554697945714]
    assert [r() for _ in range(5)] == js


def test_sandbox_score_matches_original_formula():
    a = {"ok": 2, "fail": 1, "cok": 0, "cfail": 0, "ck": {"age": 60, "cash": True}, "float": 12, "stock": 0.82}
    c = sandbox.Ctx(amt=200, day=4, hour=15, payday=True)
    p, f = sandbox.score(a, c)
    h = (2 + 0.5) / (3 + 1)
    z = 0.55 + np.log(h / (1 - h)) * 1.5 + np.exp(-60 / 120) * 1.1 - 0.7 + 0.1 - 2 * (0.18 / 2)
    assert abs(p - 1 / (1 + np.exp(-z))) < 1e-12
    assert [x[0] for x in f] == ["Hold history", "Last check-in", "Payday window", "Time of day", "Amount vs float"]


def test_sandbox_learning_loop_updates_history_and_stats():
    sb = sandbox.Sandbox(city="fra")
    before = sum(a["ok"] + a["fail"] for a in sb.agents)
    for _ in range(10):
        res = sb.run(sandbox.live_scenario(sb), record=True)
    assert res["stats"]["n"] == 10 and len(res["series"]) == 10 and len(res["log"]) == 10
    assert sum(a["ok"] + a["fail"] for a in sb.agents) >= before + 10
    assert res["ranked"][0]["p"] >= res["ranked"][-1]["p"]
