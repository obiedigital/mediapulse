"""CSV exports for the platform. Only approved rows (reviewer-approved or auto-approved) leave adscan."""
from __future__ import annotations

import csv
import json
from collections import defaultdict
from pathlib import Path

from .store import Store

AD_COLUMNS = [
    "source", "publication", "issue_date", "page", "region_type", "advertiser", "brand", "product_or_campaign",
    "product_group", "offer_text", "call_to_action", "language", "module", "area_share", "size_cols_cm",
    "cost_ratecard_bwp", "cost_basis", "telco_brands_mentioned", "creative_hash", "confidence", "review_status",
    "crop_path",
]
MENTION_COLUMNS = [
    "source", "publication", "issue_date", "page", "telco", "names_as_printed", "headline", "byline", "mention_type",
    "region_type", "host_advertiser", "spokesperson", "spokesperson_title", "sentiment", "sentiment_reason",
    "pr_driven", "pr_driven_reason", "confidence", "review_status", "crop_path",
]
EXPORTABLE = {"approved", "auto_approved"}


def _cell(v):
    if v is None:
        return ""
    if isinstance(v, list):
        return "; ".join(str(x) for x in v)
    if isinstance(v, bool):
        return "yes" if v else "no"
    return v


def export(store: Store, out_dir: Path, month: str | None = None) -> list[Path]:
    """Write ads_YYYY-MM.csv and mentions_YYYY-MM.csv per month (or one month)."""
    written: list[Path] = []
    for kind, cols, prefix in (("ad", AD_COLUMNS, "ads"), ("mention", MENTION_COLUMNS, "mentions")):
        by_month: dict[str, list[dict]] = defaultdict(list)
        for row in store.records(kind=kind, issue_date_prefix=month):
            if row["review_status"] not in EXPORTABLE:
                continue
            d = row["data"]
            by_month[(d.get("issue_date") or "nodate")[:7]].append(d)
        for m, rows in sorted(by_month.items()):
            path = out_dir / f"{prefix}_{m}.csv"
            with path.open("w", newline="") as fh:
                w = csv.DictWriter(fh, fieldnames=cols, extrasaction="ignore")
                w.writeheader()
                for d in rows:
                    w.writerow({c: _cell(d.get(c)) for c in cols})
            written.append(path)
    return written


def write_run_log(path: Path, payload: dict) -> None:
    history = []
    if path.exists():
        try:
            prev = json.loads(path.read_text())
            history = prev if isinstance(prev, list) else [prev]
        except json.JSONDecodeError:
            history = []
    history.append(payload)
    path.write_text(json.dumps(history, indent=1, ensure_ascii=False, default=str))
