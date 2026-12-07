"""Crops and perceptual hashes, so one creative is recognised across issues and titles."""
from __future__ import annotations

from pathlib import Path

import imagehash
from PIL import Image

THUMB_EDGE = 480


def crop(full: Image.Image, bbox: tuple[float, float, float, float]) -> Image.Image:
    x, y, w, h = bbox
    W, H = full.size
    box = (max(0, int(x * W)), max(0, int(y * H)), min(W, int((x + w) * W)), min(H, int((y + h) * H)))
    if box[2] <= box[0] or box[3] <= box[1]:
        return full.crop((0, 0, 1, 1))
    return full.crop(box)


def phash(img: Image.Image) -> str:
    return str(imagehash.phash(img.convert("RGB"), hash_size=16))


def distance(a: str, b: str) -> int:
    return imagehash.hex_to_hash(a) - imagehash.hex_to_hash(b)


def save_thumbnail(img: Image.Image, path: Path) -> None:
    """Small JPEG for internal review only."""
    path.parent.mkdir(parents=True, exist_ok=True)
    t = img.convert("RGB")
    t.thumbnail((THUMB_EDGE, THUMB_EDGE))
    t.save(path, "JPEG", quality=70, optimize=True)
