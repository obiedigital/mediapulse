"""SQLite store for issues and extracted records (the review queue lives here)."""
from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS issues (
  id INTEGER PRIMARY KEY, file TEXT, sha256 TEXT UNIQUE, publication TEXT, issue_date TEXT,
  pages INTEGER, processed_at TEXT
);
CREATE TABLE IF NOT EXISTS records (
  id INTEGER PRIMARY KEY, issue_id INTEGER REFERENCES issues(id), kind TEXT,
  publication TEXT, issue_date TEXT, page INTEGER, region_index INTEGER,
  data TEXT, review_status TEXT, reviewed_at TEXT, review_note TEXT
);
CREATE INDEX IF NOT EXISTS records_issue ON records(issue_id);
CREATE INDEX IF NOT EXISTS records_status ON records(review_status);
"""


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class Store:
    def __init__(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(SCHEMA)

    def issue_by_sha(self, sha: str):
        return self.db.execute("SELECT * FROM issues WHERE sha256=?", (sha,)).fetchone()

    def replace_issue(self, file: str, sha: str, publication: str | None, issue_date: str | None, pages: int) -> int:
        old = self.issue_by_sha(sha)
        if old:
            self.db.execute("DELETE FROM records WHERE issue_id=?", (old["id"],))
            self.db.execute("DELETE FROM issues WHERE id=?", (old["id"],))
        cur = self.db.execute(
            "INSERT INTO issues(file, sha256, publication, issue_date, pages, processed_at) VALUES (?,?,?,?,?,?)",
            (file, sha, publication, issue_date, pages, now()))
        self.db.commit()
        return cur.lastrowid

    def delete_pages(self, issue_id: int, pages: list[int]) -> None:
        self.db.executemany("DELETE FROM records WHERE issue_id=? AND page=?", [(issue_id, p) for p in pages])
        self.db.commit()

    def add(self, issue_id: int, kind: str, rec: dict) -> int:
        cur = self.db.execute(
            "INSERT INTO records(issue_id, kind, publication, issue_date, page, region_index, data, review_status) VALUES (?,?,?,?,?,?,?,?)",
            (issue_id, kind, rec.get("publication"), rec.get("issue_date"), rec.get("page"), rec.get("region_index"),
             json.dumps(rec, ensure_ascii=False), rec.get("review_status")))
        self.db.commit()
        return cur.lastrowid

    def records(self, kind: str | None = None, status: str | None = None, issue_date_prefix: str | None = None) -> list[dict]:
        q, args = "SELECT * FROM records WHERE 1=1", []
        if kind:
            q += " AND kind=?"; args.append(kind)
        if status:
            q += " AND review_status=?"; args.append(status)
        if issue_date_prefix:
            q += " AND issue_date LIKE ?"; args.append(issue_date_prefix + "%")
        q += " ORDER BY issue_date, publication, page, region_index, id"
        return [self._row(r) for r in self.db.execute(q, args)]

    def get(self, rid: int) -> dict | None:
        r = self.db.execute("SELECT * FROM records WHERE id=?", (rid,)).fetchone()
        return self._row(r) if r else None

    def review(self, rid: int, status: str, data: dict | None = None, note: str | None = None) -> None:
        rec = self.get(rid)
        if not rec:
            raise KeyError(rid)
        body = rec["data"]
        if data:
            body.update(data)
        body["review_status"] = status
        self.db.execute("UPDATE records SET review_status=?, data=?, reviewed_at=?, review_note=? WHERE id=?",
                        (status, json.dumps(body, ensure_ascii=False), now(), note, rid))
        self.db.commit()

    @staticmethod
    def _row(r) -> dict:
        d = dict(r)
        d["data"] = json.loads(d["data"])
        return d
