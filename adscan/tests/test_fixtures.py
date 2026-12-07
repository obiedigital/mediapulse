"""Fixture tests on the three Gazette samples (live: calls the Claude API).

These must pass before any batch run: passing them writes data/scraped/.fixtures_passed.json,
which `adscan run` requires for the inbox.
"""
from __future__ import annotations

import re

import pytest

from adscan.rules import telco_advertiser, telco_of_name

pytestmark = pytest.mark.live


def norm(s) -> str:
    return re.sub(r"[^a-z0-9]", "", str(s or "").lower())


def text(rec: dict) -> str:
    keys = ("advertiser", "brand", "product_or_campaign", "offer_text", "call_to_action", "headline", "rationale")
    return " ".join(str(rec.get(k) or "") for k in keys)


def on(records, date, page, kind=None):
    return [r for r in records.get(date, []) if r["page"] == page and (kind is None or r["kind"] == kind)]


def test_2026_11_11_p4_orange_money_full_page(live_records):
    ads = [r for r in on(live_records, "2026-11-11", 4, "ad") if r["region_type"] == "display_ad"]
    hit = [r for r in ads if telco_advertiser(r["advertiser"]) == "Orange"]
    assert hit, f"no Orange display_ad on p.4: {ads}"
    r = max(hit, key=lambda r: r["area_share"])
    assert "orange" in norm(r["advertiser"])
    brand = norm(f"{r['brand']} {r['product_or_campaign']}")
    assert "orangemoney" in brand or "maxit" in brand, r
    assert "p5" in norm(r["offer_text"]) and "orangemoney" in norm(r["offer_text"]), r["offer_text"]
    assert r["module"] == "full page", (r["module"], r["area_share"])


def test_2026_12_02_p7_orange_music_talents_full_page(live_records):
    ads = [r for r in on(live_records, "2026-12-02", 7, "ad")
           if r["region_type"] == "display_ad" and telco_advertiser(r["advertiser"]) == "Orange"]
    assert ads, on(live_records, "2026-12-02", 7)
    r = max(ads, key=lambda r: r["area_share"])
    assert "orangemusictalents" in norm(f"{r['product_or_campaign']} {r['brand']}"), r
    blob = norm(text(r))
    assert "francistown" in blob, r
    assert r["module"] == "full page", (r["module"], r["area_share"])


def test_2026_12_02_p7_mentions_auditions_date(live_records):
    """Francistown auditions on 5 Dec 2026: the date is on the ad (offer, CTA or campaign)."""
    ads = [r for r in on(live_records, "2026-12-02", 7, "ad") if telco_advertiser(r["advertiser"]) == "Orange"]
    blob = " ".join(text(r) for r in ads).lower()
    assert re.search(r"\b0?5\s*(th)?\s*dec|2026-12-05|5/12", blob), blob


def test_2026_12_02_p35_orange_music_talents_editorial(live_records):
    ms = [r for r in on(live_records, "2026-12-02", 35, "mention") if r["telco"] == "Orange" and r["region_type"] == "editorial"]
    assert ms, on(live_records, "2026-12-02", 35)
    m = next((m for m in ms if m["mention_type"] in ("subject", "quoted")), None)
    assert m, ms
    assert "orangemusictalents" in norm(f"{m['headline']} {' '.join(m['names_as_printed'])}"), m
    assert "nadisah" in norm(m["spokesperson"]), m
    assert "orange" in norm(m["spokesperson_title"]) and ("pr" in norm(m["spokesperson_title"]) or "communication" in norm(m["spokesperson_title"])), m
    assert m["sentiment"] == "positive", m


def test_2026_10_28_p19_fnb_notice_names_telcos(live_records):
    ads = [r for r in on(live_records, "2026-10-28", 19, "ad") if "fnb" in norm(r["advertiser"]) or "firstnationalbank" in norm(r["advertiser"])]
    assert ads, on(live_records, "2026-10-28", 19)
    r = ads[0]
    assert r["region_type"] == "display_ad", r
    named = {norm(n) for n in r["telco_brands_mentioned"]}
    for want in ("myzaka", "orangemoney", "smega"):
        assert any(want in n for n in named), (want, r["telco_brands_mentioned"])
    for rec in on(live_records, "2026-10-28", 19, "ad"):
        assert rec.get("telco_advertiser") is None, f"telco credited as advertiser: {rec}"


def test_2026_12_02_p10_btc_only_sponsor_mention(live_records):
    recs = on(live_records, "2026-12-02", 10)
    for r in recs:
        if r["kind"] == "ad":
            assert telco_advertiser(r["advertiser"]) != "BTC", r
            assert telco_of_name(r["brand"]) != "BTC", r
        if r["kind"] == "mention" and r["telco"] == "BTC":
            assert r["mention_type"] == "sponsor_mention", r
    assert any(r["kind"] == "mention" and r["telco"] == "BTC" and r["mention_type"] == "sponsor_mention" for r in recs), recs


def test_2026_11_11_p24_brand_paradox_passing_myzaka(live_records):
    recs = on(live_records, "2026-11-11", 24)
    ms = [r for r in recs if r["kind"] == "mention" and r["telco"] == "Mascom" and r["region_type"] == "editorial"]
    assert any("myzaka" in norm(" ".join(m["names_as_printed"])) and m["mention_type"] == "passing" for m in ms), ms
    for r in recs:
        if r["kind"] == "ad":
            assert telco_advertiser(r["advertiser"]) != "Mascom" and telco_of_name(r["brand"]) != "Mascom", r


def test_2026_11_11_p27_nothing_from_hidden_2009_layer(live_records):
    for r in on(live_records, "2026-11-11", 27):
        assert "2009" not in text(r) and "2010" not in text(r), r
        assert not any("hidden text layer" in n for n in r.get("rule_notes") or []), r
