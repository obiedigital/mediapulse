"""Local review page: the page crop beside the extracted fields, with Approve, Edit and Reject.

Run: adscan review   (serves http://127.0.0.1:5055 on this machine only)
"""
from __future__ import annotations

from pathlib import Path

from flask import Flask, abort, redirect, render_template_string, request, send_from_directory, url_for

from ..config import Settings
from ..store import Store

AD_FIELDS = ["region_type", "advertiser", "brand", "product_or_campaign", "product_group", "offer_text",
             "call_to_action", "language", "module", "size_cols_cm", "cost_ratecard_bwp", "telco_brands_mentioned"]
MENTION_FIELDS = ["telco", "names_as_printed", "headline", "mention_type", "spokesperson", "spokesperson_title",
                  "sentiment", "sentiment_reason", "pr_driven"]
LIST_FIELDS = {"telco_brands_mentioned", "names_as_printed"}
STATUSES = ["pending", "approved", "auto_approved", "rejected"]

BASE = """<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{{ title }} · adscan review</title>
<style>
 body{font:15px/1.45 system-ui,sans-serif;margin:0;color:#111} header{background:#000;color:#fff;padding:12px 24px;display:flex;gap:24px;align-items:center}
 header a{color:#fff} main{padding:20px 24px;max-width:1300px} a{color:#B35500} table{border-collapse:collapse;width:100%}
 th,td{border-bottom:1px solid #ddd;padding:6px 8px;text-align:left;vertical-align:top;font-size:14px} th{background:#f5f5f5}
 .tag{display:inline-block;padding:1px 6px;border-radius:3px;background:#eee;font-size:12px} .pending{background:#FFE3C7}
 .grid{display:grid;grid-template-columns:minmax(0,1fr) 460px;gap:24px} img.crop{max-width:100%;border:1px solid #ccc;background:#fafafa}
 label{display:block;font-size:12px;font-weight:600;margin-top:10px} input,select,textarea{width:100%;font:inherit;padding:5px;box-sizing:border-box}
 button{font:inherit;padding:7px 14px;margin:14px 8px 0 0;border:1px solid #333;background:#fff;cursor:pointer}
 button.ok{background:#FF7900;border-color:#B35500} :focus-visible{outline:3px solid #FF7900;outline-offset:2px} .muted{color:#555;font-size:13px}
</style></head><body><header><strong>adscan review</strong>
{% for s in statuses %}<a href="{{ url_for('index', status=s) }}">{{ s }} ({{ counts.get(s,0) }})</a>{% endfor %}</header><main>{{ body|safe }}</main></body></html>"""

INDEX = """<h1>{{ status }} records</h1>
<table><caption class="muted" style="text-align:left">Ads and mentions; select a row to review.</caption>
<thead><tr><th>ID</th><th>Kind</th><th>Issue</th><th>Page</th><th>Type</th><th>Advertiser / telco</th><th>Brand / headline</th><th>Conf.</th><th>Why in queue</th></tr></thead><tbody>
{% for r in rows %}{% set d = r.data %}<tr>
<td><a href="{{ url_for('record', rid=r.id) }}">{{ r.id }}</a></td><td>{{ r.kind }}</td><td>{{ d.publication }} {{ d.issue_date }}</td><td>{{ d.page }}</td>
<td>{{ d.region_type }}{% if d.mention_type %} · {{ d.mention_type }}{% endif %}</td>
<td>{{ d.advertiser or d.telco or '' }}</td><td>{{ d.brand or d.headline or '' }}</td><td>{{ '%.2f'|format(d.confidence or 0) }}</td>
<td class="muted">{{ reasons(d, r.kind)|join('; ') }}</td></tr>{% else %}<tr><td colspan="9">Nothing here.</td></tr>{% endfor %}
</tbody></table>"""

RECORD = """<p><a href="{{ url_for('index', status='pending') }}">Back to queue</a></p>
<h1>{{ r.kind|capitalize }} #{{ r.id }} <span class="tag {{ r.review_status }}">{{ r.review_status }}</span></h1>
<p class="muted">{{ d.publication }} · {{ d.issue_date }} · page {{ d.page }} · region {{ d.region_index }} · confidence {{ '%.2f'|format(d.confidence or 0) }}</p>
<div class="grid"><div><img class="crop" src="{{ url_for('crop', path=d.crop_path) }}" alt="Page crop for this record">
<p class="muted"><strong>Model rationale:</strong> {{ d.rationale }}</p>
{% if d.rule_notes %}<p class="muted"><strong>Rules applied:</strong> {{ d.rule_notes|join('; ') }}</p>{% endif %}
{% if d.sentiment_reason %}<p class="muted"><strong>Sentiment reason:</strong> {{ d.sentiment_reason }}</p>{% endif %}
{% if d.area_share is not none %}<p class="muted">Area share {{ '%.1f'|format((d.area_share or 0)*100) }}% · cost basis {{ d.cost_basis }} · creative {{ d.creative_hash }}</p>{% endif %}
</div><form method="post">
{% for f in fields %}<label for="f_{{ f }}">{{ f.replace('_',' ') }}</label>
<input id="f_{{ f }}" name="{{ f }}" value="{{ val(d.get(f)) }}">{% endfor %}
<label for="note">Review note</label><textarea id="note" name="note" rows="2"></textarea>
<button class="ok" name="action" value="approve">Approve</button><button name="action" value="edit">Save edits and approve</button><button name="action" value="reject">Reject</button>
</form></div>"""


def reasons(d: dict, kind: str) -> list[str]:
    out = []
    if (d.get("confidence") or 0) < 0.8:
        out.append("low confidence")
    if kind == "mention" or d.get("telco_advertiser"):
        out.append("telco record")
    if d.get("cost_basis") == "rate card lookup":
        out.append("cost lookup")
    if any("hidden text" in n for n in d.get("rule_notes") or []):
        out.append("hidden-text warning")
    return out


def create_app(settings: Settings) -> Flask:
    app = Flask(__name__)
    store = Store(settings.db_path)

    def counts():
        return {s: n for s, n in store.db.execute("SELECT review_status, COUNT(*) FROM records GROUP BY review_status")}

    def page(title, body):
        return render_template_string(BASE, title=title, body=body, statuses=STATUSES, counts=counts())

    def val(v):
        if isinstance(v, list):
            return "; ".join(map(str, v))
        return "" if v is None else v

    @app.get("/")
    def index():
        status = request.args.get("status", "pending")
        rows = store.records(status=status)
        return page(status, render_template_string(INDEX, rows=rows, status=status, reasons=reasons))

    @app.route("/record/<int:rid>", methods=["GET", "POST"])
    def record(rid: int):
        r = store.get(rid)
        if not r:
            abort(404)
        fields = AD_FIELDS if r["kind"] == "ad" else MENTION_FIELDS
        if request.method == "POST":
            action = request.form.get("action")
            note = request.form.get("note") or None
            if action == "reject":
                store.review(rid, "rejected", note=note)
            else:
                edits = None
                if action == "edit":
                    edits = {}
                    for f in fields:
                        v = request.form.get(f, "").strip()
                        if f in LIST_FIELDS:
                            edits[f] = [x.strip() for x in v.split(";") if x.strip()]
                        elif f == "cost_ratecard_bwp":
                            edits[f] = float(v) if v else None
                            edits["cost_basis"] = "manual entry" if v else r["data"].get("cost_basis")
                        elif f == "pr_driven":
                            edits[f] = {"yes": True, "true": True, "no": False, "false": False}.get(v.lower())
                        else:
                            edits[f] = v or None
                store.review(rid, "approved", data=edits, note=note)
            nxt = store.records(status="pending")
            return redirect(url_for("record", rid=nxt[0]["id"]) if nxt else url_for("index"))
        return page(f"#{rid}", render_template_string(RECORD, r=r, d=r["data"], fields=fields, val=val))

    @app.get("/crops/<path:path>")
    def crop(path: str):
        # Serve thumbnails from the crops folder only.
        rel = path[len("crops/"):] if path.startswith("crops/") else path
        return send_from_directory(Path(settings.crops_dir).resolve(), rel)

    return app
