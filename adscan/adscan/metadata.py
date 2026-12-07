"""Publication and issue date from the file name, or from the masthead text when the name is unclear."""
from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date
from pathlib import Path

from .config import Settings

MONTHS = {m: i for i, m in enumerate(
    ["january", "february", "march", "april", "may", "june", "july", "august",
     "september", "october", "november", "december"], 1)}
MONTHS.update({k[:3]: v for k, v in list(MONTHS.items())})
MONTHS["sept"] = 9

_DMY = re.compile(r"(?<!\d)(\d{1,2})(?:st|nd|rd|th)?[\s_\-.]*([A-Za-z]{3,9})[\s_\-.,]*(\d{4})(?!\d)")
_ISO = re.compile(r"(?<!\d)(\d{4})[-_.](\d{2})[-_.](\d{2})(?!\d)")
_COMPACT = re.compile(r"(?<!\d)(20\d{2})(\d{2})(\d{2})(?!\d)")


@dataclass
class IssueMeta:
    publication: str | None
    issue_date: date | None
    publication_source: str  # filename | masthead | default | unknown
    date_source: str


def parse_date(text: str) -> date | None:
    for m in _ISO.finditer(text):
        try:
            return date(int(m[1]), int(m[2]), int(m[3]))
        except ValueError:
            pass
    for m in _DMY.finditer(text):
        mon = MONTHS.get(m[2].lower())
        if mon:
            try:
                return date(int(m[3]), mon, int(m[1]))
            except ValueError:
                pass
    for m in _COMPACT.finditer(text):
        try:
            return date(int(m[1]), int(m[2]), int(m[3]))
        except ValueError:
            pass
    return None


def find_publication(text: str, settings: Settings) -> str | None:
    """Longest alias match wins, so 'The Botswana Gazette' beats 'Gazette'."""
    flat = re.sub(r"[\s_\-]+", " ", text).lower()
    best: tuple[int, str] | None = None
    for p in settings.publishers:
        for n in p.names():
            if re.search(r"\b" + re.escape(n.lower()) + r"\b", flat):
                if not best or len(n) > best[0]:
                    best = (len(n), p.name)
    return best[1] if best else None


def from_filename(path: Path, settings: Settings) -> IssueMeta:
    stem = path.stem
    pub = find_publication(stem, settings)
    d = parse_date(stem.replace("_", " "))
    return IssueMeta(pub, d, "filename" if pub else "unknown", "filename" if d else "unknown")


def resolve(path: Path, masthead_text: str, settings: Settings, default_publication: str | None = None) -> IssueMeta:
    """File name first; masthead text (visible text of the first pages) fills the gaps."""
    meta = from_filename(path, settings)
    if not meta.publication:
        pub = find_publication(masthead_text, settings)
        if pub:
            meta.publication, meta.publication_source = pub, "masthead"
        elif default_publication:
            meta.publication, meta.publication_source = default_publication, "default"
    if not meta.issue_date:
        d = parse_date(masthead_text)
        if d:
            meta.issue_date, meta.date_source = d, "masthead"
    return meta
