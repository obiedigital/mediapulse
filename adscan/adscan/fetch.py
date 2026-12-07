"""Optional per-publisher fetcher. Off by default; no crawling.

It downloads one URL per issue, built from the publisher's url_template, and only when
config/adscan.yaml has fetcher.enabled: true AND the publisher is marked permitted: true
in config/publishers.yaml. Use it only where the publisher allows automated download
under your subscription.
"""
from __future__ import annotations

import urllib.request
from datetime import date
from pathlib import Path

from .config import Settings

USER_AGENT = "adscan/0.1 (e-edition download for a subscriber)"


class FetchNotAllowed(RuntimeError):
    pass


def fetch_issue(settings: Settings, publication: str, issue_date: date) -> Path:
    if not settings.fetcher.get("enabled"):
        raise FetchNotAllowed("The fetcher is disabled (config/adscan.yaml: fetcher.enabled is false).")
    pub = settings.publisher(publication)
    if not pub:
        raise FetchNotAllowed(f"Unknown publication: {publication}")
    if not pub.fetch.get("permitted"):
        raise FetchNotAllowed(f"{pub.name} is not marked permitted in config/publishers.yaml.")
    template = pub.fetch.get("url_template")
    if not template:
        raise FetchNotAllowed(f"{pub.name} has no url_template.")
    url = template.format(date=issue_date)
    dest = settings.inbox / f"{pub.name.replace(' ', '_')}_{issue_date.isoformat()}.pdf"
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=120) as resp:
        if "pdf" not in (resp.headers.get("Content-Type") or "").lower():
            raise RuntimeError(f"{url} did not return a PDF")
        dest.write_bytes(resp.read())
    return dest
