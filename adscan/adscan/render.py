"""Page rendering and the text-layer hint.

The rendered image is the source of truth. The text layer is only a hint, and only its
visible part: e-editions can carry leftover text from old layouts under images or off the
page (the Gazette of 11 Nov 2026, p.27, holds 2009 text). Text drawn underneath a later
image or shape, or outside the page, is dropped from the hint.
"""
from __future__ import annotations

import io
import math
import re
from dataclasses import dataclass

import pymupdf
from PIL import Image

# Claude 4.7+ vision limits (high-resolution tier)
MAX_EDGE = 2576
MAX_VISUAL_TOKENS = 4784


def resized_size(width: int, height: int, max_edge: int = MAX_EDGE, max_tokens: int = MAX_VISUAL_TOKENS) -> tuple[int, int]:
    """The size Claude resizes an image to (before padding); send this size so pixel coordinates map 1:1."""
    def fits(w: int, h: int) -> bool:
        return (math.ceil(w / 28) * 28 <= max_edge and math.ceil(h / 28) * 28 <= max_edge
                and math.ceil(w / 28) * math.ceil(h / 28) <= max_tokens)
    if fits(width, height):
        return width, height
    if height > width:
        h, w = resized_size(height, width, max_edge, max_tokens)
        return w, h
    aspect = width / height
    lo, hi = 1, width
    while lo + 1 < hi:
        mid = (lo + hi) // 2
        if fits(mid, max(round(mid / aspect), 1)):
            lo = mid
        else:
            hi = mid
    return lo, max(round(lo / aspect), 1)


@dataclass
class RenderedPage:
    number: int               # 1-based
    full: Image.Image         # rendered at render_dpi
    model_image: Image.Image  # resized to the model's processing size
    visible_text: str
    hidden_text: str

    def model_png(self) -> bytes:
        buf = io.BytesIO()
        self.model_image.save(buf, "PNG", optimize=True)
        return buf.getvalue()

    def thumbnail_png(self, max_edge: int) -> bytes:
        im = self.full.copy()
        im.thumbnail((max_edge, max_edge))
        buf = io.BytesIO()
        im.save(buf, "PNG", optimize=True)
        return buf.getvalue()


def _textless_pixmap(doc: pymupdf.Document, index: int, dpi: int) -> pymupdf.Pixmap:
    """Render the page with every text object removed (images and line art kept)."""
    tmp = pymupdf.open()
    tmp.insert_pdf(doc, from_page=index, to_page=index)
    pg = tmp[0]
    pg.add_redact_annot(pg.rect)
    pg.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE,
                        graphics=pymupdf.PDF_REDACT_LINE_ART_NONE,
                        text=pymupdf.PDF_REDACT_TEXT_REMOVE)
    return pg.get_pixmap(dpi=dpi)


def split_text_layer(doc: pymupdf.Document, index: int, dpi: int = 100) -> tuple[str, str]:
    """Return (visible_text, hidden_text).

    A word counts as visible only if removing the text layer changes the rendered pixels
    under it. Text beneath an opaque image or shape, white-on-white, or off the page leaves
    the pixels unchanged, so it is hidden; so does a clipped sliver too thin to read.
    """
    page = doc[index]
    a = page.get_pixmap(dpi=dpi)
    b = _textless_pixmap(doc, index, dpi)
    ia = Image.frombytes("RGB", (a.width, a.height), a.samples).convert("L")
    ib = Image.frombytes("RGB", (b.width, b.height), b.samples).convert("L")
    from PIL import ImageChops
    diff = ImageChops.difference(ia, ib).point(lambda v: 255 if v > 24 else 0)
    scale = dpi / 72
    W, H = diff.size

    def visible(x0: float, y0: float, x1: float, y1: float) -> bool:
        box = (max(0, int(x0 * scale)), max(0, int(y0 * scale)), min(W, int(math.ceil(x1 * scale))), min(H, int(math.ceil(y1 * scale))))
        if box[2] <= box[0] or box[3] <= box[1]:
            return False
        region = diff.crop(box)
        changed = sum(region.histogram()[255:])
        if changed / max(1, region.width * region.height) <= 0.02:
            return False
        # A clipped sliver of old text changes only a thin strip; require the change to
        # span at least ~half the word's height so it would be readable.
        rows = sum(1 for y in range(region.height) if region.crop((0, y, region.width, y + 1)).getbbox())
        return rows / region.height >= 0.45

    # Judge visibility per text line (short words alone have too little ink to measure).
    lines: dict[tuple[int, int], list[tuple]] = {}
    for w in page.get_text("words", sort=False):
        lines.setdefault((w[5], w[6]), []).append(w)
    vis: list[str] = []
    hid: list[str] = []
    for words in lines.values():
        x0 = min(w[0] for w in words); y0 = min(w[1] for w in words)
        x1 = max(w[2] for w in words); y1 = max(w[3] for w in words)
        target = vis if visible(x0, y0, x1, y1) else hid
        target.append("\n" + " ".join(w[4] for w in words))
    clean = lambda parts: re.sub(r"\n\s+", "\n", "".join(parts)).strip()
    return clean(vis), clean(hid)


def render_page(doc: pymupdf.Document, index: int, dpi: int = 150) -> RenderedPage:
    page = doc[index]
    pix = page.get_pixmap(dpi=dpi)
    full = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    w, h = resized_size(full.width, full.height)
    model_image = full if (w, h) == full.size else full.resize((w, h), Image.LANCZOS)
    vis, hid = split_text_layer(doc, index)
    return RenderedPage(index + 1, full, model_image, vis, hid)
