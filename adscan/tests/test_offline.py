"""Offline tests: everything that does not need the Claude API."""
from __future__ import annotations

import csv
from datetime import date
from pathlib import Path

import pymupdf
import pytest

from adscan import rules
from adscan.config import Publisher
from adscan.export import AD_COLUMNS, export
from adscan.metadata import from_filename, parse_date, resolve
from adscan.pipeline import Pipeline, RunStats, text_says_pure_news
from adscan.render import resized_size, split_text_layer
from adscan.schema import PageExtraction, Region, SkipCheck, TelcoMention, PixelBox
from adscan.sizing import size_of
from adscan.store import Store

from .conftest import SAMPLES, have_samples

GAZETTE = Publisher(name="The Botswana Gazette", aliases=["Botswana Gazette", "Gazette"], publisher_entity="The Botswana Gazette",
                    page_mm=(280, 405), margins_mm=(10, 12, 10, 12), columns=5, gutter_mm=5.3)


# ---- metadata ---------------------------------------------------------------
def test_filename_date(settings):
    m = from_filename(Path("28_October_2026.pdf"), settings)
    assert m.issue_date == date(2026, 10, 28) and m.publication is None


def test_filename_with_publication(settings):
    m = from_filename(Path("Mmegi_2026-11-03.pdf"), settings)
    assert m.publication == "Mmegi" and m.issue_date == date(2026, 11, 3)


def test_masthead_fills_publication(settings):
    m = resolve(Path("28_October_2026.pdf"), "THE BOTSWANA GAZETTE WEDNESDAY 28 OCTOBER 2026 PAGE 7", settings)
    assert m.publication == "The Botswana Gazette" and m.publication_source == "masthead"


def test_parse_date_forms():
    assert parse_date("Wednesday 02 December 2026") == date(2026, 12, 2)
    assert parse_date("2026-12-02") == date(2026, 12, 2)
    assert parse_date("5th Sept 2026") == date(2026, 9, 5)


# ---- rendering and the hidden text layer -------------------------------------
def test_resized_size_within_limits():
    w, h = resized_size(1654, 2392)
    assert (w + 27) // 28 * ((h + 27) // 28) <= 4784 and max(w, h) <= 2576


@pytest.mark.skipif(not have_samples(), reason="sample PDFs not in inbox/samples")
def test_hidden_2009_text_excluded_from_hint():
    doc = pymupdf.open(SAMPLES / "11_November_2026.pdf")
    visible, hidden = split_text_layer(doc, 26)
    assert "2009" in hidden
    assert "2009" not in visible and "2010" not in visible
    assert "Dabilo" in visible  # the real article stays in the hint


@pytest.mark.skipif(not have_samples(), reason="sample PDFs not in inbox/samples")
def test_real_text_under_transparent_images_stays_visible():
    doc = pymupdf.open(SAMPLES / "02_December_2026.pdf")
    visible, _ = split_text_layer(doc, 9)
    assert "Celebrating 30 Years" in visible


def test_pure_news_heuristic():
    news = "THE GAZETTE PAGE 3\nNEWS\nBYLINE\n" + "Council members met on Tuesday to discuss the budget. " * 60
    assert text_says_pure_news(news)
    assert not text_says_pure_news(news + " Call us on www.example.co.bw")
    assert not text_says_pure_news(news + " Orange Money agents")
    assert not text_says_pure_news("ADVERTISEMENT\nshort")


# ---- sizing -----------------------------------------------------------------
def test_full_page_module():
    s = size_of((0.03, 0.03, 0.94, 0.94), 4, GAZETTE)
    assert s.module == "full page" and s.size_cols_cm.startswith("5 x")
    assert s.cost_ratecard_bwp is None and s.cost_basis == "unknown"


def test_modules():
    assert size_of((0.04, 0.5, 0.92, 0.46), 9, GAZETTE).module == "half page"
    assert size_of((0.04, 0.5, 0.46, 0.46), 9, GAZETTE).module == "quarter page"
    assert size_of((0.04, 0.8, 0.92, 0.12), 9, GAZETTE).module == "strip"
    assert size_of((0.5, 0.75, 0.3, 0.2), 9, GAZETTE).module == "below eighth"
    assert size_of((0.04, 0.85, 0.5, 0.1), 1, GAZETTE).module == "front-page solus"


def test_rate_card_lookup_only_when_present():
    priced = Publisher(**{**GAZETTE.__dict__, "rate_card": {"full page": 25000.0}})
    s = size_of((0.03, 0.03, 0.94, 0.94), 4, priced)
    assert s.cost_ratecard_bwp == 25000.0 and s.cost_basis == "rate card lookup"
    assert size_of((0.04, 0.5, 0.46, 0.46), 9, priced).cost_basis == "unknown"


# ---- attribution rules -------------------------------------------------------
def region(**kw) -> dict:
    base = dict(region_type="display_ad", advertiser=None, brand=None, product_or_campaign=None, offer_text=None,
                call_to_action=None, language="English", telco_brands_mentioned=[], sponsor_logos=[],
                is_publisher_house_ad=False, headline=None, byline=None, telco_mentions=[], spokesperson=None,
                spokesperson_title=None, spokesperson_telco=None, pr_driven=None, pr_driven_reason=None,
                confidence=0.9, rationale="")
    base.update(kw)
    return base


def test_telco_named_in_bank_ad_is_not_credited():
    r, sponsors = rules.apply(region(advertiser="First National Bank of Botswana Limited", brand="MyZaka",
                                     telco_brands_mentioned=["Orange Money", "Smega"]), GAZETTE)
    assert r["telco_advertiser"] is None
    assert r["brand"] == "First National Bank of Botswana Limited"
    assert set(r["telco_brands_mentioned"]) == {"Orange Money", "Smega", "MyZaka"}
    assert not sponsors


def test_sponsor_logo_becomes_sponsor_mention():
    r, sponsors = rules.apply(region(region_type="editorial", advertiser=None, headline="BAC marks 30-year milestone",
                                     sponsor_logos=["BTC", "Choppies"]), GAZETTE)
    assert r["telco_advertiser"] is None
    assert [s["telco"] for s in sponsors] == ["BTC"] and sponsors[0]["mention_type"] == "sponsor_mention"


def test_operator_own_logo_is_not_a_sponsor_mention():
    _, sponsors = rules.apply(region(advertiser="Orange Botswana", sponsor_logos=["Orange"]), GAZETTE)
    assert sponsors == []


def test_house_ad_goes_to_publisher():
    r, _ = rules.apply(region(advertiser="Gazette", offer_text="Tired of sharing?", is_publisher_house_ad=True), GAZETTE)
    assert r["region_type"] == "other" and r["advertiser"] == "The Botswana Gazette"


def test_operator_advertisers_recognised():
    assert rules.telco_advertiser("Orange Botswana (Pty) Ltd") == "Orange"
    assert rules.telco_advertiser("Mascom Wireless Botswana") == "Mascom"
    assert rules.telco_advertiser("Botswana Telecommunications Corporation Limited") == "BTC"
    assert rules.telco_advertiser("First National Bank of Botswana Limited") is None
    assert rules.telco_of_name("Max it") == "Orange" and rules.telco_of_name("Smega") == "BTC"


# ---- pipeline, review queue and export with a stand-in extractor ---------------
class FakeExtractor:
    """Returns a fixed extraction; used only to test the code path, never as data."""
    def __init__(self, regions):
        self.regions = regions
        self.calls = 0

    def extract_page(self, png, width, height, publication, issue_date, page, text_hint):
        self.calls += 1
        return PageExtraction(page_is_pure_news=False, masthead_publication=None, masthead_date=None, regions=self.regions(width, height))

    def skip_check(self, png):
        return SkipCheck(contains_advertising=True, contains_telco=False)


def synthetic_pdf(path: Path) -> None:
    doc = pymupdf.open()
    page = doc.new_page(width=280 / 25.4 * 72, height=405 / 25.4 * 72)
    page.insert_text((40, 40), "THE BOTSWANA GAZETTE WEDNESDAY 02 DECEMBER 2026 PAGE 7 ADVERTISEMENT", fontsize=9)
    doc.save(path)


def test_pipeline_review_and_export(tmp_path, settings):
    pdf = tmp_path / "02_December_2026.pdf"
    synthetic_pdf(pdf)

    def regions(W, H):
        r = lambda **kw: Region(**region(**kw), bbox=PixelBox(x=int(0.03 * W), y=int(0.03 * H), w=int(0.94 * W), h=int(0.94 * H)))
        return [
            r(advertiser="Orange Botswana", brand="Orange", product_or_campaign="Orange Music Talents", confidence=0.95),
            r(advertiser="Sefalana Holdings", brand="Sefalana", product_or_campaign="Festive specials", confidence=0.92),
            r(advertiser="Acme Ltd", brand="Acme", confidence=0.5),
            r(region_type="editorial", headline="Talent search", telco_mentions=[TelcoMention(
                telco="Orange", names_as_printed=["Orange Music Talents"], mention_type="quoted", sentiment="positive",
                sentiment_reason="Praises the programme")], spokesperson="A. Person", spokesperson_title="PR Manager",
              spokesperson_telco="Orange", confidence=0.9),
        ]

    s = settings
    s2 = type(s)(**{**s.__dict__, "output_dir": tmp_path / "out"})
    store = Store(s2.db_path)
    pipe = Pipeline(s2, FakeExtractor(regions), store)
    stats = RunStats()
    meta = pipe.process_file(pdf, stats)
    assert not stats.errors, stats.errors
    assert meta.publication == "The Botswana Gazette" and meta.issue_date == date(2026, 12, 2)

    ads = {r["data"]["advertiser"]: r for r in store.records(kind="ad")}
    assert ads["Orange Botswana"]["review_status"] == "pending"        # telco ad
    assert ads["Sefalana Holdings"]["review_status"] == "auto_approved"
    assert ads["Acme Ltd"]["review_status"] == "pending"               # low confidence
    assert ads["Orange Botswana"]["data"]["module"] == "full page"
    assert ads["Orange Botswana"]["data"]["cost_basis"] == "unknown"
    assert len(ads["Orange Botswana"]["data"]["creative_hash"]) == 64
    assert (s2.output_dir / ads["Orange Botswana"]["data"]["crop_path"]).exists()
    mention = store.records(kind="mention")[0]
    assert mention["data"]["spokesperson"] == "A. Person" and mention["review_status"] == "pending"

    # only approved rows are exported
    store.review(ads["Orange Botswana"]["id"], "approved")
    store.review(ads["Acme Ltd"]["id"], "rejected")
    files = export(store, s2.output_dir)
    ads_csv = next(f for f in files if f.name == "ads_2026-12.csv")
    rows = list(csv.DictReader(ads_csv.open()))
    assert [r["advertiser"] for r in rows] == ["Orange Botswana", "Sefalana Holdings"]
    assert list(rows[0].keys()) == AD_COLUMNS
    assert rows[0]["source"] == "adscan"
    assert not any(f.name.startswith("mentions_") for f in files)  # mention still pending


def test_cli_blocks_batch_without_fixtures(tmp_path, settings, monkeypatch, capsys):
    from adscan import cli
    s2 = type(settings)(**{**settings.__dict__, "output_dir": tmp_path / "out", "inbox": tmp_path / "inbox"})
    (tmp_path / "inbox").mkdir()
    (tmp_path / "inbox" / "x.pdf").write_bytes(b"%PDF-1.4")
    monkeypatch.setattr(cli, "load_settings", lambda: s2)
    assert cli.main(["run"]) == 2
    assert "Batch run blocked" in capsys.readouterr().err


def test_fetcher_disabled_by_default(settings):
    from adscan.fetch import FetchNotAllowed, fetch_issue
    with pytest.raises(FetchNotAllowed):
        fetch_issue(settings, "The Botswana Gazette", date(2026, 12, 2))


def test_review_page_approve_edit_reject(tmp_path, settings):
    from adscan.review.app import create_app
    s2 = type(settings)(**{**settings.__dict__, "output_dir": tmp_path / "out"})
    store = Store(s2.db_path)
    crop = s2.crops_dir / "x" / "p01_r00.jpg"
    crop.parent.mkdir(parents=True)
    crop.write_bytes(b"\xff\xd8\xff")
    base = {"publication": "The Botswana Gazette", "issue_date": "2026-12-02", "page": 7, "region_index": 0,
            "crop_path": "crops/x/p01_r00.jpg", "confidence": 0.9, "rationale": "r", "rule_notes": []}
    a = store.add(1, "ad", {**base, "advertiser": "Orange Botswana", "telco_advertiser": "Orange", "brand": "Orange",
                            "telco_brands_mentioned": [], "review_status": "pending"})
    b = store.add(1, "ad", {**base, "advertiser": "Acme", "telco_brands_mentioned": [], "review_status": "pending"})
    c = store.add(1, "ad", {**base, "advertiser": "Beta", "telco_brands_mentioned": [], "review_status": "pending"})
    client = create_app(s2).test_client()
    assert b"Orange Botswana" in client.get("/").data
    assert client.get(f"/record/{a}").status_code == 200
    assert client.get("/crops/crops/x/p01_r00.jpg").status_code == 200
    assert client.get("/crops/../adscan.db").status_code == 404
    client.post(f"/record/{a}", data={"action": "approve"})
    client.post(f"/record/{b}", data={"action": "edit", "advertiser": "Acme Holdings", "telco_brands_mentioned": "MyZaka; Smega"})
    client.post(f"/record/{c}", data={"action": "reject"})
    assert store.get(a)["review_status"] == "approved"
    assert store.get(b)["data"]["advertiser"] == "Acme Holdings" and store.get(b)["data"]["telco_brands_mentioned"] == ["MyZaka", "Smega"]
    assert store.get(c)["review_status"] == "rejected"
