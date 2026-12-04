"""The reKwano engine: gradient-boosted classifier with isotonic calibration.

* `train` fits LightGBM on point-in-time features, holding out the most recent slice of the
  training window to fit an isotonic calibrator, so output probabilities are calibrated.
* `contributions` returns per-prediction feature contributions (TreeSHAP values from LightGBM,
  in log-odds of the uncalibrated score), grouped into the driver names used in the UI.
* Models are stored as JSON (booster text + calibration curve) so they load without pickle.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from datetime import datetime
from functools import lru_cache
from pathlib import Path

import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.isotonic import IsotonicRegression

from .models import utcnow
from .config import settings
from .features import FEATURE_GROUPS, FEATURES, baseline_prediction

PARAMS = dict(
    objective="binary", learning_rate=0.05, num_leaves=15, min_data_in_leaf=40,
    feature_fraction=0.9, bagging_fraction=0.9, bagging_freq=1, lambda_l2=1.0,
    verbose=-1, seed=7, deterministic=True, num_threads=2,
)
N_ROUNDS = 250


def _matrix(X: pd.DataFrame | np.ndarray) -> np.ndarray:
    if isinstance(X, pd.DataFrame):
        return X[FEATURES].to_numpy(dtype=float)
    return np.asarray(X, dtype=float)


@dataclass
class TrainedModel:
    version: str
    booster: lgb.Booster
    cal_x: np.ndarray
    cal_y: np.ndarray
    trained_at: str = ""
    train_rows: int = 0
    reference: dict = field(default_factory=dict)  # feature histograms for drift checks

    # -- scoring ---------------------------------------------------------------
    def raw_proba(self, X: pd.DataFrame | np.ndarray) -> np.ndarray:
        return self.booster.predict(_matrix(X))

    def predict_proba(self, X: pd.DataFrame | np.ndarray) -> np.ndarray:
        raw = self.raw_proba(X)
        if len(self.cal_x) < 2:
            return raw
        return np.clip(np.interp(raw, self.cal_x, self.cal_y), 0.01, 0.99)

    def contributions(self, X: pd.DataFrame | np.ndarray) -> list[dict[str, float]]:
        contrib = self.booster.predict(_matrix(X), pred_contrib=True)
        out = []
        for row in contrib:
            d = {g: float(sum(row[FEATURES.index(f)] for f in feats)) for g, feats in FEATURE_GROUPS.items()}
            d["_base"] = float(row[-1])
            out.append(d)
        return out

    # -- persistence -----------------------------------------------------------
    def to_json(self) -> str:
        return json.dumps({
            "version": self.version, "booster": self.booster.model_to_string(),
            "cal_x": self.cal_x.tolist(), "cal_y": self.cal_y.tolist(),
            "trained_at": self.trained_at, "train_rows": self.train_rows,
            "reference": self.reference, "features": FEATURES,
        })

    @classmethod
    def from_json(cls, s: str) -> "TrainedModel":
        d = json.loads(s)
        return cls(version=d["version"], booster=lgb.Booster(model_str=d["booster"]),
                   cal_x=np.array(d["cal_x"]), cal_y=np.array(d["cal_y"]),
                   trained_at=d.get("trained_at", ""), train_rows=d.get("train_rows", 0),
                   reference=d.get("reference", {}))


def _reference_hist(X: pd.DataFrame) -> dict:
    ref = {}
    for f in FEATURES:
        v = X[f].to_numpy(dtype=float)
        edges = np.unique(np.quantile(v, np.linspace(0, 1, 11)))
        if len(edges) < 3:
            edges = np.array([v.min() - 0.5, v.min() + 0.5, v.max() + 0.5]) if len(v) else np.array([0, 1, 2])
        counts, _ = np.histogram(v, bins=edges)
        ref[f] = {"edges": edges.tolist(), "share": (counts / max(1, counts.sum())).tolist()}
    return ref


def psi(reference: dict, values: np.ndarray) -> float:
    """Population stability index of `values` against a stored reference histogram."""
    edges = np.array(reference["edges"], dtype=float)
    exp = np.array(reference["share"], dtype=float)
    v = np.clip(values, edges[0], edges[-1])
    counts, _ = np.histogram(v, bins=edges)
    act = counts / max(1, counts.sum())
    exp, act = np.clip(exp, 1e-4, None), np.clip(act, 1e-4, None)
    return float(np.sum((act - exp) * np.log(act / exp)))


def train(X: pd.DataFrame, y: np.ndarray, version: str, calib_frac: float = 0.2) -> TrainedModel:
    """Fit on time-ordered rows: the last `calib_frac` of rows calibrates the probabilities."""
    n = len(X)
    cut = int(n * (1 - calib_frac))
    Xf, yf = X[FEATURES].astype(float), np.asarray(y, dtype=int)
    booster = lgb.train(PARAMS, lgb.Dataset(Xf.iloc[:cut], yf[:cut]), num_boost_round=N_ROUNDS)
    raw = booster.predict(Xf.iloc[cut:])
    iso = IsotonicRegression(out_of_bounds="clip", y_min=0.0, y_max=1.0).fit(raw, yf[cut:])
    return TrainedModel(
        version=version, booster=booster,
        cal_x=np.asarray(iso.X_thresholds_), cal_y=np.asarray(iso.y_thresholds_),
        trained_at=utcnow().isoformat(timespec="seconds"), train_rows=n,
        # Drift reference: the most recent quarter of training rows, so routing or seasonal changes
        # already absorbed in training do not raise alerts forever.
        reference=_reference_hist(Xf.iloc[int(n * 0.75):]),
    )


def evaluate(model: TrainedModel, X: pd.DataFrame, y: np.ndarray) -> dict:
    y = np.asarray(y, dtype=int)
    p = model.predict_proba(X)
    base = baseline_prediction(X)
    return {
        "accuracy": float(np.mean((p >= 0.5).astype(int) == y)),
        "baseline_accuracy": float(np.mean(base == y)),
        "brier": float(np.mean((p - y) ** 2)),
        "n_test": int(len(y)),
        "p": p, "baseline": base,
    }


# -- model store ---------------------------------------------------------------
def model_path(tenant_id: str, version: str) -> Path:
    return settings.model_dir / tenant_id / f"{version}.json"


def save_model(tenant_id: str, model: TrainedModel) -> Path:
    path = model_path(tenant_id, model.version)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(model.to_json())
    load_model.cache_clear()
    return path


@lru_cache(maxsize=16)
def load_model(tenant_id: str, version: str) -> TrainedModel:
    return TrainedModel.from_json(model_path(tenant_id, version).read_text())


def tier(p: float) -> str:
    """Status tier shown in the UI instead of any balance."""
    if p >= 0.75:
        return "strong"
    if p >= 0.6:
        return "likely"
    if p >= 0.4:
        return "unsure"
    return "unlikely"
