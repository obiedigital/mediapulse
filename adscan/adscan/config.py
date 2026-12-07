"""Configuration: repo paths, run settings, publisher register, .env."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import yaml
from dotenv import load_dotenv

# adscan/adscan/config.py -> repo root is two levels above the package directory
def _find_root() -> Path:
    if os.environ.get("ADSCAN_ROOT"):
        return Path(os.environ["ADSCAN_ROOT"])
    for base in (Path(__file__).resolve().parents[2], Path.cwd(), *Path.cwd().parents):
        if (base / "config" / "adscan.yaml").exists():
            return base
    return Path.cwd()


REPO_ROOT = _find_root()


@dataclass
class Publisher:
    name: str
    aliases: list[str] = field(default_factory=list)
    publisher_entity: str | None = None
    frequency: str | None = None
    page_mm: tuple[float, float] | None = None
    margins_mm: tuple[float, float, float, float] | None = None  # left, top, right, bottom
    columns: int | None = None
    gutter_mm: float | None = None
    rate_card: dict[str, float] = field(default_factory=dict)
    fetch: dict[str, Any] = field(default_factory=dict)

    def names(self) -> list[str]:
        return [self.name, *self.aliases]

    def printable_box(self) -> tuple[float, float, float, float]:
        """Printable area as page fractions (x0, y0, x1, y1). Whole page if margins unknown."""
        if not self.page_mm or not self.margins_mm:
            return (0.0, 0.0, 1.0, 1.0)
        w, h = self.page_mm
        l, t, r, b = self.margins_mm
        return (l / w, t / h, 1 - r / w, 1 - b / h)


@dataclass
class Settings:
    root: Path
    inbox: Path
    output_dir: Path
    render_dpi: int
    extract: dict[str, Any]
    skip_check: dict[str, Any]
    review: dict[str, Any]
    fetcher: dict[str, Any]
    publishers: list[Publisher]

    @property
    def crops_dir(self) -> Path:
        return self.output_dir / "crops"

    @property
    def cache_dir(self) -> Path:
        return self.output_dir / "cache"

    @property
    def db_path(self) -> Path:
        return self.output_dir / "adscan.db"

    def publisher(self, name: str | None) -> Publisher | None:
        if not name:
            return None
        key = _norm(name)
        for p in self.publishers:
            if any(_norm(n) == key for n in p.names()):
                return p
        return None


def _norm(s: str) -> str:
    return "".join(ch for ch in s.lower() if ch.isalnum())


def load_settings(root: Path | None = None) -> Settings:
    root = Path(root or REPO_ROOT)
    load_dotenv(root / ".env")
    run = yaml.safe_load((root / "config" / "adscan.yaml").read_text()) or {}
    pubs_raw = yaml.safe_load((root / "config" / "publishers.yaml").read_text()) or {}
    publishers = []
    for p in pubs_raw.get("publishers", []):
        publishers.append(Publisher(
            name=p["name"], aliases=p.get("aliases") or [], publisher_entity=p.get("publisher_entity"),
            frequency=p.get("frequency"),
            page_mm=tuple(p["page_mm"]) if p.get("page_mm") else None,
            margins_mm=tuple(p["margins_mm"]) if p.get("margins_mm") else None,
            columns=p.get("columns"), gutter_mm=p.get("gutter_mm"),
            rate_card={k: float(v) for k, v in (p.get("rate_card") or {}).items() if v not in (None, "")},
            fetch=p.get("fetch") or {},
        ))
    out = root / run.get("output_dir", "data/scraped")
    return Settings(
        root=root, inbox=root / run.get("inbox", "inbox"), output_dir=out,
        render_dpi=int(run.get("render_dpi", 150)),
        extract=run.get("extract") or {}, skip_check=run.get("skip_check") or {},
        review=run.get("review") or {}, fetcher=run.get("fetcher") or {}, publishers=publishers,
    )
