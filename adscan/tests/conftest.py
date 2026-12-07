"""Shared fixtures. Live tests run adscan on the fixture pages of the three Gazette samples."""
from __future__ import annotations

import os
from pathlib import Path

import pytest
from dotenv import load_dotenv

from adscan.config import REPO_ROOT, load_settings

SAMPLES = REPO_ROOT / "inbox" / "samples"
FIXTURE_PAGES = {
    "28_October_2026.pdf": [19],
    "11_November_2026.pdf": [4, 24, 27],
    "02_December_2026.pdf": [7, 10, 35],
}

load_dotenv(REPO_ROOT / ".env")


def have_samples() -> bool:
    return all((SAMPLES / f).exists() for f in FIXTURE_PAGES)


@pytest.fixture(scope="session")
def settings():
    return load_settings()


@pytest.fixture(scope="session")
def live_records(settings, tmp_path_factory):
    """Run the real pipeline (Claude API) on the fixture pages; returns {issue_date: [records]}."""
    if not os.environ.get("ANTHROPIC_API_KEY"):
        pytest.skip("ANTHROPIC_API_KEY is not set (put it in .env)")
    if not have_samples():
        pytest.skip(f"Sample PDFs missing from {SAMPLES}")
    from adscan.extract import Extractor
    from adscan.pipeline import Pipeline, RunStats
    from adscan.store import Store

    out = tmp_path_factory.mktemp("scraped")
    s = load_settings()
    s.output_dir = out  # crops and DB in a temp folder
    extractor = Extractor(s.extract, s.skip_check, settings.cache_dir)  # shared response cache: no re-billing
    store = Store(out / "adscan.db")
    pipe = Pipeline(s, extractor, store)
    stats = RunStats()
    for name, pages in FIXTURE_PAGES.items():
        pipe.process_file(SAMPLES / name, stats, pages=pages, force=True)
    assert not stats.errors, stats.errors
    records: dict[str, list[dict]] = {}
    for r in store.records():
        d = dict(r["data"], kind=r["kind"])
        records.setdefault(d["issue_date"], []).append(d)
    return records


_live = {"passed": 0, "other": 0}


def pytest_runtest_logreport(report):
    if "live" in report.keywords and report.when == "call":
        _live["passed" if report.passed else "other"] += 1
    elif "live" in report.keywords and report.when == "setup" and report.skipped:
        _live["other"] += 1


def pytest_sessionfinish(session, exitstatus):
    """All live fixture tests passed: unlock batch runs for this prompt version and model."""
    if exitstatus == 0 and _live["passed"] >= 7 and _live["other"] == 0:
        from adscan.cli import mark_fixtures_passed
        mark_fixtures_passed(load_settings())
