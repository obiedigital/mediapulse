"""Product group lookup using the platform's own mapping.

Sources, later ones win:
1. data/orange_media_placements_*.csv (product_raw / product_group per brand)
2. config/product_groups.csv, the mapping exported from the platform's editor
   (columns product_clean, brand, product_group), if present
Telco ads only; other advertisers get an empty group.
"""
from __future__ import annotations

import csv
import re
from pathlib import Path


def _n(s: str | None) -> str:
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


class ProductGroups:
    def __init__(self, root: Path):
        self.map: dict[tuple[str, str], str] = {}
        for f in sorted((root / "data").glob("orange_media_placements_*.csv")):
            with f.open(newline="") as fh:
                for row in csv.DictReader(fh):
                    g = (row.get("product_group") or "").strip()
                    if g and g != "Unclassified":
                        self.map[(row.get("brand_adjusted", ""), _n(row.get("product_raw")))] = g
        editor = root / "config" / "product_groups.csv"
        if editor.exists():
            with editor.open(newline="") as fh:
                for row in csv.DictReader(fh):
                    g = (row.get("product_group") or "").strip()
                    if g:
                        self.map[(row.get("brand", ""), _n(row.get("product_clean")))] = g

    def lookup(self, telco: str | None, *names: str | None) -> str:
        if not telco:
            return ""
        keys = [_n(n) for n in names if _n(n)]
        for k in keys:
            if (telco, k) in self.map:
                return self.map[(telco, k)]
        # longest known product name contained in the campaign text
        best = ("", 0)
        for (brand, prod), g in self.map.items():
            if brand != telco or len(prod) < 4:
                continue
            for k in keys:
                if prod in k and len(prod) > best[1]:
                    best = (g, len(prod))
        return best[0] or "Unclassified"
