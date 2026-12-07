"""Per-file, per-page processing: render, (maybe skip), extract, enforce rules, size, store."""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field
from pathlib import Path

import pymupdf

from . import fingerprint, rules
from .config import Publisher, Settings
from .extract import ExtractionError, Extractor, FatalError
from .metadata import IssueMeta, resolve
from .products import ProductGroups
from .render import RenderedPage, render_page, split_text_layer
from .sizing import size_of
from .store import Store

AD_CUES = re.compile(
    r"advertisement|advertorial|sponsored|promotion|notice|tender|vacanc|classified|"
    r"ts\s*(?:&|and)\s*cs|terms and conditions|www\.|\.co\.bw|\.bw\b|@|apply now|call us|dial\s*\*|"
    r"\(pty\)|\blimited\b|\bP\s?\d", re.I)
TELCO_CUES = re.compile(r"\borange\b|\bmascom\b|\bbtc\b|myzaka|mysurf|smega|max\s?it|bemobile", re.I)
YEAR = re.compile(r"\b(19[5-9]\d|20\d\d)\b")


def text_says_pure_news(visible_text: str) -> bool:
    """The text layer alone suggests editorial only (no ad cues, no telco names)."""
    if len(visible_text) < 1500:  # little text: likely image-heavy, could be an ad
        return False
    body = "\n".join(visible_text.splitlines()[3:])  # skip the running head
    return not AD_CUES.search(body) and not TELCO_CUES.search(visible_text)


def hidden_only_years(page: RenderedPage) -> set[str]:
    return set(YEAR.findall(page.hidden_text)) - set(YEAR.findall(page.visible_text))


def _record_text(rec: dict) -> str:
    keys = ("advertiser", "brand", "product_or_campaign", "offer_text", "call_to_action", "headline", "byline")
    return " ".join(str(rec.get(k) or "") for k in keys)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


@dataclass
class RunStats:
    files: list[dict] = field(default_factory=list)
    pages_total: int = 0
    pages_extracted: int = 0
    pages_skipped: list[dict] = field(default_factory=list)
    regions: int = 0
    ads: int = 0
    mentions: int = 0
    errors: list[dict] = field(default_factory=list)


class Pipeline:
    def __init__(self, settings: Settings, extractor: Extractor, store: Store):
        self.s = settings
        self.x = extractor
        self.store = store
        self.groups = ProductGroups(settings.root)
        self.threshold = float(settings.review.get("confidence_threshold", 0.8))

    # ---------------------------------------------------------------------
    def process_file(self, path: Path, stats: RunStats, pages: list[int] | None = None, force: bool = False) -> IssueMeta | None:
        doc = pymupdf.open(path)
        sha = sha256_file(path)
        existing = self.store.issue_by_sha(sha)
        if existing and not force and pages is None:
            stats.files.append({"file": str(path), "status": "already processed (use --force to redo)"})
            return None

        head = " ".join(split_text_layer(doc, i)[0][:600] for i in range(min(3, len(doc))))
        meta = resolve(path, head, self.s)
        publisher = self.s.publisher(meta.publication)
        iso = meta.issue_date.isoformat() if meta.issue_date else None

        if existing and pages is not None:
            issue_id = existing["id"]
            self.store.delete_pages(issue_id, pages)
        else:
            issue_id = self.store.replace_issue(str(path), sha, meta.publication, iso, len(doc))

        targets = pages or list(range(1, len(doc) + 1))
        file_info = {"file": str(path), "publication": meta.publication, "publication_source": meta.publication_source,
                     "issue_date": iso, "date_source": meta.date_source, "pages": len(doc), "pages_processed": len(targets)}
        stats.files.append(file_info)
        for n in targets:
            stats.pages_total += 1
            try:
                self._page(doc, n, meta, publisher, issue_id, stats)
            except FatalError:
                raise
            except ExtractionError as e:
                stats.errors.append({"file": str(path), "page": n, "error": str(e)})
            except Exception as e:  # keep going; log the page
                stats.errors.append({"file": str(path), "page": n, "error": f"{type(e).__name__}: {e}"})
        return meta

    # ---------------------------------------------------------------------
    def _page(self, doc, n: int, meta: IssueMeta, publisher: Publisher | None, issue_id: int, stats: RunStats) -> None:
        page = render_page(doc, n - 1, self.s.render_dpi)
        iso = meta.issue_date.isoformat() if meta.issue_date else None

        if self.s.skip_check.get("enabled", True) and text_says_pure_news(page.visible_text):
            check = self.x.skip_check(page.thumbnail_png(int(self.s.skip_check.get("max_edge_px", 1000))))
            if not check.contains_advertising and not check.contains_telco:
                stats.pages_skipped.append({"publication": meta.publication, "issue_date": iso, "page": n,
                                            "reason": "text layer and image check agree: pure news"})
                return

        W, H = page.model_image.size
        result = self.x.extract_page(page.model_png(), W, H, meta.publication, iso, n, page.visible_text)
        stats.pages_extracted += 1
        ghost_years = hidden_only_years(page)

        for idx, region in enumerate(result.regions):
            stats.regions += 1
            raw = region.model_dump()
            b = raw.pop("bbox")
            x0, y0 = max(0.0, b["x"] / W), max(0.0, b["y"] / H)
            bbox = (round(x0, 4), round(y0, 4), round(min(1 - x0, b["w"] / W), 4), round(min(1 - y0, b["h"] / H), 4))
            r, sponsors = rules.apply(raw, publisher)

            img = fingerprint.crop(page.full, bbox)
            crop_rel = Path("crops") / f"{(meta.publication or 'unknown').replace(' ', '_')}_{iso or 'nodate'}" / f"p{n:02d}_r{idx:02d}.jpg"
            fingerprint.save_thumbnail(img, self.s.output_dir / crop_rel)
            base = {"source": "adscan", "publication": meta.publication, "issue_date": iso, "page": n,
                    "region_index": idx, "bbox": bbox, "crop_path": str(crop_rel), "confidence": r["confidence"],
                    "rationale": r["rationale"], "rule_notes": r["rule_notes"]}

            ghost = sorted(y for y in ghost_years if y in _record_text(r))
            if ghost:
                base["rule_notes"] = base["rule_notes"] + [f"mentions year(s) {', '.join(ghost)} found only in the hidden text layer"]

            if r["region_type"] in rules.AD_TYPES:
                self._ad(r, base, n, publisher, img, issue_id, force_review=bool(ghost))
                stats.ads += 1
            for m in r.get("telco_mentions") or []:
                if r["region_type"] not in ("editorial", "advertorial"):
                    continue
                self._mention(r, m, base, issue_id, force_review=bool(ghost))
                stats.mentions += 1
            for sp in sponsors:
                self._mention(r, sp, base, issue_id, force_review=bool(ghost))
                stats.mentions += 1

    # ---------------------------------------------------------------------
    def _ad(self, r: dict, base: dict, page_no: int, publisher: Publisher | None, img, issue_id: int, force_review: bool) -> None:
        size = size_of(base["bbox"], page_no, publisher)
        telco = r.get("telco_advertiser")
        rec = {
            **base,
            "region_type": r["region_type"], "advertiser": r.get("advertiser"), "brand": r.get("brand"),
            "product_or_campaign": r.get("product_or_campaign"),
            "product_group": self.groups.lookup(telco, r.get("product_or_campaign"), r.get("brand")),
            "offer_text": r.get("offer_text"), "call_to_action": r.get("call_to_action"), "language": r.get("language"),
            "module": size.module, "area_share": size.area_share, "size_cols_cm": size.size_cols_cm,
            "cost_ratecard_bwp": size.cost_ratecard_bwp, "cost_basis": size.cost_basis,
            "telco_brands_mentioned": r.get("telco_brands_mentioned") or [], "telco_advertiser": telco,
            "creative_hash": fingerprint.phash(img),
        }
        pending = (r["confidence"] < self.threshold or telco is not None
                   or size.cost_basis == "rate card lookup" or force_review)
        rec["review_status"] = "pending" if pending else "auto_approved"
        self.store.add(issue_id, "ad", rec)

    def _mention(self, r: dict, m: dict, base: dict, issue_id: int, force_review: bool) -> None:
        quoted = m.get("mention_type") in ("quoted", "subject") and r.get("spokesperson_telco") in (None, m["telco"])
        rec = {
            **base,
            "telco": m["telco"], "names_as_printed": m.get("names_as_printed") or [],
            "region_type": r["region_type"] if m.get("mention_type") != "sponsor_mention" else m.get("host_region_type"),
            "headline": m.get("headline") if m.get("mention_type") == "sponsor_mention" else r.get("headline"),
            "byline": r.get("byline"),
            "mention_type": m.get("mention_type"),
            "host_advertiser": m.get("host_advertiser") if m.get("mention_type") == "sponsor_mention" else r.get("advertiser"),
            "spokesperson": r.get("spokesperson") if quoted else None,
            "spokesperson_title": r.get("spokesperson_title") if quoted else None,
            "sentiment": m.get("sentiment"), "sentiment_reason": m.get("sentiment_reason"),
            "pr_driven": r.get("pr_driven"), "pr_driven_reason": r.get("pr_driven_reason"),
        }
        # Every telco mention is reviewed (the review rule sends any telco record to the queue).
        rec["review_status"] = "pending"
        self.store.add(issue_id, "mention", rec)
