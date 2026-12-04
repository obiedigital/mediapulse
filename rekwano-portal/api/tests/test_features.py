from datetime import datetime, timedelta

import pandas as pd

from rekwano.features import CHECKIN_CAP_H, FEATURES, FeatureBuilder, baseline_prediction

T0 = datetime(2026, 11, 20, 8, 0)


def builder(events):
    return FeatureBuilder.from_events({"A": "low", "B": "high"}, events)


def test_no_checkin_means_status_minus_one_and_capped_age():
    f = builder([]).row("A", T0, 200)
    assert f["last_checkin_status"] == -1
    assert f["hours_since_checkin"] == CHECKIN_CAP_H
    assert f["hold_rate_30d"] == 0.5  # (0 + 1) / (0 + 2) prior
    assert f["float_band"] == 0


def test_last_checkin_status_and_age():
    fb = builder([("A", T0, "checkin_no_cash"), ("A", T0 + timedelta(hours=1), "checkin_cash")])
    f = fb.row("A", T0 + timedelta(hours=3, minutes=30), 500)
    assert f["last_checkin_status"] == 1
    assert abs(f["hours_since_checkin"] - 2.5) < 1e-6
    assert f["amount"] == 500


def test_point_in_time_excludes_events_at_or_after_query_time():
    fb = builder([("A", T0, "checkin_cash"), ("A", T0 + timedelta(hours=2), "checkin_no_cash"),
                  ("A", T0 + timedelta(hours=2), "hold_failed")])
    f = fb.row("A", T0 + timedelta(hours=2), 200)  # same timestamp as the later events
    assert f["last_checkin_status"] == 1
    assert f["holds_30d"] == 0


def test_stale_checkin_beyond_cap_is_ignored():
    fb = builder([("A", T0, "checkin_cash")])
    f = fb.row("A", T0 + timedelta(hours=CHECKIN_CAP_H + 1), 200)
    assert f["last_checkin_status"] == -1


def test_hold_history_uses_30_day_window_and_queue_load_3h():
    ev = [("A", T0 - timedelta(days=40), "hold_failed")]  # outside the window
    ev += [("A", T0 - timedelta(days=2, hours=i), "hold_completed") for i in range(3)]
    ev += [("A", T0 - timedelta(hours=1), "hold_completed"), ("A", T0 - timedelta(hours=2), "hold_failed"),
           ("A", T0 - timedelta(hours=4), "hold_completed")]
    f = builder(ev).row("A", T0, 200)
    assert f["holds_30d"] == 6
    assert abs(f["hold_rate_30d"] - (5 + 1) / (6 + 2)) < 1e-9
    assert f["queue_load_3h"] == 1  # only completed holds in the last 3 hours count


def test_calendar_features_and_payday_window():
    fb = builder([])
    f = fb.row("B", datetime(2026, 11, 28, 13, 30), 1000)  # Saturday the 28th
    assert f["hour"] == 13.5 and f["weekday"] == 5 and f["payday_window"] == 1 and f["float_band"] == 2
    assert fb.row("B", datetime(2026, 12, 2, 9), 100)["payday_window"] == 1
    assert fb.row("B", datetime(2026, 12, 10, 9), 100)["payday_window"] == 0


def test_frame_columns_and_baseline_rule():
    fb = builder([("A", T0, "checkin_cash"), ("B", T0, "checkin_no_cash")])
    X = fb.frame([("A", T0 + timedelta(hours=1), 200), ("B", T0 + timedelta(hours=1), 200),
                  ("A", T0 + timedelta(days=5), 200)])
    assert list(X.columns) == FEATURES
    assert baseline_prediction(X).tolist() == [1, 0, 0]
    assert baseline_prediction(X.iloc[0].to_dict()) == 1


def test_unknown_agent_events_are_ignored():
    fb = builder([("Z", T0, "checkin_cash")])
    assert isinstance(fb.frame([("A", T0, 100)]), pd.DataFrame)
