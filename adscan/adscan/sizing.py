"""Ad size: share of the printable page, module, columns x cm, and rate-card cost.

Cost comes only from a rate card entry in config/publishers.yaml. With no entry the cost
is left empty and cost_basis is 'unknown'. Nothing is estimated.
"""
from __future__ import annotations

from dataclasses import dataclass

from .config import Publisher

MODULES = ["full page", "half page", "quarter page", "eighth page", "strip", "front-page solus", "below eighth"]


@dataclass
class Size:
    area_share: float          # 0..1 of the printable page
    module: str
    size_cols_cm: str | None   # e.g. "5 x 37.5"; None when the grid is unknown
    cost_ratecard_bwp: float | None
    cost_basis: str            # "rate card lookup" | "unknown"


def clip_to_printable(bbox: tuple[float, float, float, float], printable: tuple[float, float, float, float]) -> tuple[float, float, float, float]:
    """bbox and printable as page fractions; returns the clipped bbox as (x, y, w, h)."""
    x, y, w, h = bbox
    px0, py0, px1, py1 = printable
    x0, y0 = max(x, px0), max(y, py0)
    x1, y1 = min(x + w, px1), min(y + h, py1)
    return (x0, y0, max(0.0, x1 - x0), max(0.0, y1 - y0))


def module_for(share: float, w_share: float, h_share: float, page: int) -> str:
    """w_share/h_share: width and height as shares of the printable width/height."""
    if share >= 0.80:
        return "full page"
    if page == 1:
        return "front-page solus"
    if w_share >= 0.85 and h_share <= 0.20:
        return "strip"
    if share >= 0.38:
        return "half page"
    if share >= 0.18:
        return "quarter page"
    if share >= 0.08:
        return "eighth page"
    return "below eighth"


def size_of(bbox: tuple[float, float, float, float], page: int, publisher: Publisher | None) -> Size:
    printable = publisher.printable_box() if publisher else (0.0, 0.0, 1.0, 1.0)
    pw, ph = printable[2] - printable[0], printable[3] - printable[1]
    _, _, cw, ch = clip_to_printable(bbox, printable)
    w_share, h_share = cw / pw, ch / ph
    share = round(w_share * h_share, 4)
    module = module_for(share, w_share, h_share, page)

    cols_cm = None
    if publisher and publisher.page_mm and publisher.columns:
        w_mm = cw * publisher.page_mm[0]
        h_mm = ch * publisher.page_mm[1]
        gutter = publisher.gutter_mm or 0.0
        printable_w_mm = pw * publisher.page_mm[0]
        col_w = (printable_w_mm - (publisher.columns - 1) * gutter) / publisher.columns
        cols = max(1, min(publisher.columns, round((w_mm + gutter) / (col_w + gutter))))
        cols_cm = f"{cols} x {h_mm / 10:.1f}"

    price = publisher.rate_card.get(module) if publisher else None
    if price is not None:
        return Size(share, module, cols_cm, round(float(price), 2), "rate card lookup")
    return Size(share, module, cols_cm, None, "unknown")
