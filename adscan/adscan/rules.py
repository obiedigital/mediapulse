"""Attribution rules, enforced in code whatever the model returned.

1. A telco is credited with an ad only when it is the advertiser. Its name in the copy
   goes to telco_brands_mentioned.
2. A sponsor logo inside another organisation's ad, advertorial or article becomes a
   sponsor_mention record, never an ad for the sponsor.
3. Vacancies, tenders and statutory notices keep their own region_type so the platform can
   apply the media reports' exclusion rule.
4. The newspaper's own house ads are region_type 'other', advertiser = the publisher.
"""
from __future__ import annotations

import re

from .config import Publisher

AD_TYPES = {"display_ad", "classified", "tender_or_notice", "vacancy", "advertorial", "other"}

# Sub-brand (normalised) -> parent operator
TELCO_NAMES: dict[str, str] = {
    "orange": "Orange", "orangebotswana": "Orange", "orangemoney": "Orange", "maxit": "Orange",
    "maxitapp": "Orange", "orangemusictalents": "Orange", "om": "Orange",
    "mascom": "Mascom", "mascomwireless": "Mascom", "myzaka": "Mascom", "mysurf": "Mascom",
    "mascomsoftphone": "Mascom", "mascommyzaka": "Mascom",
    "btc": "BTC", "botswanatelecommunicationscorporation": "BTC", "botswanatelecommunications": "BTC",
    "smega": "BTC", "bemobile": "BTC", "btcsmega": "BTC",
}

# Advertiser strings that identify the operator itself (not a partner)
_ADVERTISER_PATTERNS = [
    (re.compile(r"\borange\s*botswana\b|\borange\s*money\s*botswana\b|^orange\b(?!.*\bbank\b)", re.I), "Orange"),
    (re.compile(r"\bmascom\b", re.I), "Mascom"),
    (re.compile(r"\bbotswana\s+telecommunications\s+corporation\b|^btc\b|\bbtc\s+(limited|ltd)\b", re.I), "BTC"),
]


def norm(s: str | None) -> str:
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


def telco_of_name(name: str | None) -> str | None:
    """Parent operator for a brand or sub-brand name, else None."""
    n = norm(name)
    if not n:
        return None
    if n in TELCO_NAMES:
        return TELCO_NAMES[n]
    for key, parent in TELCO_NAMES.items():
        if len(key) >= 5 and key in n:
            return parent
    return None


def telco_advertiser(advertiser: str | None) -> str | None:
    """Operator if the advertiser string is the operator itself."""
    if not advertiser:
        return None
    for pat, parent in _ADVERTISER_PATTERNS:
        if pat.search(advertiser.strip()):
            return parent
    return None


def _dedupe(items: list[str]) -> list[str]:
    seen, out = set(), []
    for i in items:
        k = norm(i)
        if k and k not in seen:
            seen.add(k)
            out.append(i.strip())
    return out


def is_publisher(name: str | None, publisher: Publisher | None) -> bool:
    if not name or not publisher:
        return False
    n = norm(name)
    return any(norm(a) and (norm(a) == n or norm(a) in n) for a in publisher.names() + [publisher.publisher_entity or ""])


def apply(region: dict, publisher: Publisher | None) -> tuple[dict, list[dict]]:
    """Return (cleaned region, sponsor_mention records). `region` is a plain dict of Region fields."""
    r = dict(region)
    notes: list[str] = []
    r["telco_brands_mentioned"] = _dedupe(list(r.get("telco_brands_mentioned") or []))
    adv_telco = telco_advertiser(r.get("advertiser"))

    # Rule 4: house ads
    if r.get("is_publisher_house_ad") or (r["region_type"] in AD_TYPES and is_publisher(r.get("advertiser"), publisher)):
        if r["region_type"] != "other":
            notes.append(f"house ad: region_type {r['region_type']} -> other")
        r["region_type"] = "other"
        if publisher:
            r["advertiser"] = publisher.publisher_entity or publisher.name
        adv_telco = None

    # Rule 1: a telco brand on a non-telco advertiser's ad is a mention, not the brand
    if r["region_type"] in AD_TYPES:
        brand_telco = telco_of_name(r.get("brand"))
        if brand_telco and not adv_telco:
            r["telco_brands_mentioned"] = _dedupe(r["telco_brands_mentioned"] + [r["brand"]])
            notes.append(f"brand '{r['brand']}' is a telco but the advertiser is not; moved to telco_brands_mentioned")
            r["brand"] = r.get("advertiser")
        if not r.get("advertiser") and brand_telco:
            notes.append("telco brand without a legible advertiser: not credited")
    r["telco_advertiser"] = adv_telco if r["region_type"] in AD_TYPES else None

    # Rule 2: sponsor logos never become ads for the sponsor
    sponsors: list[dict] = []
    for name in _dedupe(list(r.get("sponsor_logos") or [])):
        parent = telco_of_name(name)
        if parent and parent == adv_telco:
            continue  # the operator's own logo on its own ad
        if parent:
            sponsors.append({
                "telco": parent, "names_as_printed": [name], "mention_type": "sponsor_mention",
                "host_region_type": r["region_type"], "host_advertiser": r.get("advertiser"),
                "headline": r.get("headline") or r.get("product_or_campaign"),
            })
            if name not in r["telco_brands_mentioned"]:
                r["telco_brands_mentioned"].append(name)
    r["rule_notes"] = notes
    return r, sponsors
