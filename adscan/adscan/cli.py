"""adscan command line.

  adscan run --samples              run the three Gazette samples in ./inbox/samples/
  adscan run [FILES...]             batch-run ./inbox/*.pdf (needs passing fixtures first)
  adscan table                      print every extracted record (all review states)
  adscan review                     local review page on http://127.0.0.1:5055
  adscan export [--month YYYY-MM]   write approved rows to data/scraped/*.csv
  adscan fetch PUBLICATION DATE     optional fetcher (off unless permitted)
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from datetime import date
from pathlib import Path

from . import __version__
from .config import load_settings
from .export import export, write_run_log
from .extract import Extractor, FatalError
from .pipeline import Pipeline, RunStats
from .prompt import PROMPT_VERSION
from .store import Store, now

MARKER = ".fixtures_passed.json"


def fixtures_passed(settings) -> bool:
    p = settings.output_dir / MARKER
    if not p.exists():
        return False
    try:
        info = json.loads(p.read_text())
    except json.JSONDecodeError:
        return False
    return info.get("prompt_version") == PROMPT_VERSION and info.get("model") == settings.extract.get("model")


def mark_fixtures_passed(settings) -> None:
    settings.output_dir.mkdir(parents=True, exist_ok=True)
    (settings.output_dir / MARKER).write_text(json.dumps({
        "prompt_version": PROMPT_VERSION, "model": settings.extract.get("model"), "passed_at": now()}))


def run(settings, files: list[Path], pages: list[int] | None, force: bool) -> dict:
    store = Store(settings.db_path)
    extractor = Extractor(settings.extract, settings.skip_check, settings.cache_dir)
    pipe = Pipeline(settings, extractor, store)
    stats = RunStats()
    t0 = time.time()
    for f in files:
        print(f"• {f.name}", flush=True)
        pipe.process_file(f, stats, pages=pages, force=force)
    log = {
        "adscan_version": __version__, "prompt_version": PROMPT_VERSION, "finished_at": now(),
        "seconds": round(time.time() - t0, 1), "models": {"extract": settings.extract.get("model"),
                                                          "skip_check": settings.skip_check.get("model")},
        "files": stats.files, "pages": stats.pages_total, "pages_extracted": stats.pages_extracted,
        "pages_skipped": stats.pages_skipped, "regions": stats.regions, "ads": stats.ads,
        "mentions": stats.mentions, "errors": stats.errors, "usage": extractor.usage.as_dict(),
    }
    write_run_log(settings.output_dir / "run_log.json", log)
    return log


def print_table(settings, prefix: str | None) -> None:
    store = Store(settings.db_path)
    rows = store.records(issue_date_prefix=prefix)
    if not rows:
        print("No records yet.")
        return
    print(f"{'id':>4} {'issue':10} {'pg':>3} {'kind':7} {'type':16} {'advertiser / telco':34} {'brand / headline':40} {'module':14} {'conf':>4} status")
    for r in rows:
        d = r["data"]
        who = d.get("advertiser") or d.get("telco") or ""
        what = d.get("brand") or d.get("headline") or ""
        typ = d.get("region_type") or ""
        if r["kind"] == "mention":
            typ = f"{typ}/{d.get('mention_type')}"
        print(f"{r['id']:>4} {d.get('issue_date') or '':10} {d.get('page'):>3} {r['kind']:7} {typ[:16]:16} {who[:34]:34} {what[:40]:40} "
              f"{(d.get('module') or '')[:14]:14} {d.get('confidence') or 0:4.2f} {r['review_status']}")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="adscan", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run", help="extract ads and mentions")
    r.add_argument("files", nargs="*", type=Path)
    r.add_argument("--samples", action="store_true", help="run inbox/samples/*.pdf (the fixture issues)")
    r.add_argument("--pages", help="comma-separated page numbers, e.g. 4,7")
    r.add_argument("--force", action="store_true", help="re-process files already in the store")
    t = sub.add_parser("table", help="print extracted records")
    t.add_argument("--month")
    sub.add_parser("review", help="start the local review page")
    e = sub.add_parser("export", help="write approved rows to CSV")
    e.add_argument("--month")
    f = sub.add_parser("fetch", help="download one issue from a permitted publisher")
    f.add_argument("publication")
    f.add_argument("date", type=date.fromisoformat)
    args = ap.parse_args(argv)
    settings = load_settings()

    if args.cmd == "run":
        if args.samples:
            files = sorted((settings.inbox / "samples").glob("*.pdf"))
        elif args.files:
            files = args.files
        else:
            files = sorted(settings.inbox.glob("*.pdf"))
            if not fixtures_passed(settings):
                print("Batch run blocked: the fixture tests have not passed for this prompt and model.\n"
                      "Run: pytest adscan/tests  (needs ANTHROPIC_API_KEY), then try again.", file=sys.stderr)
                return 2
        if not files:
            print("No PDFs found.", file=sys.stderr)
            return 1
        pages = [int(p) for p in args.pages.split(",")] if args.pages else None
        try:
            log = run(settings, files, pages, args.force)
        except FatalError as e:
            print(f"\nStopped: {e}", file=sys.stderr)
            return 2
        u = log["usage"]
        print(f"\n{log['pages']} pages · {log['pages_extracted']} extracted · {len(log['pages_skipped'])} skipped · "
              f"{log['ads']} ads · {log['mentions']} mentions · {len(log['errors'])} errors\n"
              f"{u['model_calls']} model calls ({u['cached_responses_used']} from cache) · "
              f"{u['input_tokens']:,} input + {u['output_tokens']:,} output tokens")
        for err in log["errors"]:
            print(f"  ! {Path(err['file']).name} p.{err['page']}: {err['error']}", file=sys.stderr)
        return 0 if not log["errors"] else 1
    if args.cmd == "table":
        print_table(settings, args.month)
        return 0
    if args.cmd == "review":
        from .review.app import create_app
        port = int(settings.review.get("port", 5055))
        print(f"Review page: http://127.0.0.1:{port}")
        create_app(settings).run(host="127.0.0.1", port=port, debug=False)
        return 0
    if args.cmd == "export":
        for p in export(Store(settings.db_path), settings.output_dir, args.month):
            print(p)
        return 0
    if args.cmd == "fetch":
        from .fetch import FetchNotAllowed, fetch_issue
        try:
            print(fetch_issue(settings, args.publication, args.date))
        except FetchNotAllowed as e:
            print(e, file=sys.stderr)
            return 2
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main())
