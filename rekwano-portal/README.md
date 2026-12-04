# reKwano Intelligence Portal

An operations and intelligence portal for mobile money cash networks. It answers one question:
**which agents and areas will run out of cash, when, and what should we do about it?**

The portal shows status tiers and probabilities only. It moves no money and stores no balances,
PINs or wallet contents. Customer identifiers are hashed on arrival.

> Everything in this repository runs on a **synthetic demo network** for Gaborone and Francistown.
> Demo data carries a persistent DEMO DATA tag in the UI and in every export. Simulated accuracy
> is not a reKwano result; measured accuracy comes from a backtest on real app logs, imported
> through the Model performance page.

## What is in it

| Module | Route | What it does |
|---|---|---|
| Network overview | `/` | KPIs (requests, first-time success, failed cash-outs avoided, agents live, agents at risk), MapLibre map of agents coloured by predicted status, areas most at risk. Every KPI opens its underlying rows. |
| Cash forecast | `/forecast` | Per agent and per area: chance of holding P100/P200/P500/P1000 at +1 h, +4 h and close. Payday what-if (calendar / force on / force off), day-of-month and hour-of-day effects. |
| Alerts and actions | `/alerts` | Ranked at-risk agents with one suggested action (float top-up, rebalance or redirect, notify agent). Open → actioned → resolved workflow, notes, append-only audit trail, live refresh over SSE. |
| Agent profile | `/agents/[id]` | Forecast matrix, driver breakdown (per-prediction TreeSHAP contributions), 90-day hold history, queue load by hour, reliability, check-in confirmation rate, peer comparison, recent events, alerts. |
| Model performance | `/model` | Engine vs last check-in rule, rolling accuracy, calibration, precision and recall (both classes), threshold trade-off, drift checks (PSI), retrain history and deploy. **Upload a backtest CSV** to create a run. Measured and simulated runs are labelled separately. |
| Customer impact | `/impact` | Failed cash-outs avoided, wasted trips avoided, customer minutes saved (stated assumption), churn-risk cohorts, by area. |
| Simulation sandbox | `/sandbox` | The original live simulation, now scored by the API (`rekwano/sandbox.py`, a faithful port; same seeded RNG). |
| Admin | `/admin` | Data quality, tenants, data-sharing agreement, retention and purge, users and roles, data sources, API keys, CSV exports, access log. |
| Max it embed view | `/embed/maxit` | Customer-facing "cash near you" preview with tiers only, behind `FLAG_MAXIT_EMBED`. |

Global filters (city, time range, amount) sit in the top bar and persist; saved views store
filters plus page per user. Every metric shows its source and whether it is **Observed**
(counted from logged events), **Simulated** (counterfactual or demo simulation), **Projected**
(model forecast or estimate on stated assumptions) or **Measured** (backtest on real app logs).

## Run it

### Docker Compose

```bash
docker compose up --build -d
```

```bash
docker compose run --rm seed
```

Open http://localhost:3000 and pick a demo role. API docs: http://localhost:8000/docs.

### Without Docker (SQLite)

```bash
cd api && python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
```

```bash
python -m rekwano.seed
```

```bash
uvicorn rekwano.main:app --port 8000
```

In another terminal:

```bash
cd web && npm install && npm run build && npm start
```

`python -m rekwano.seed --as-of 2026-11-27T10:00` sets the demo clock, for example to land in the
month-end payday window. Seeding takes about 20 seconds.

### Static preview

`web/demo` builds the same pages and components as a static site with no API, for sharing a
look at the demo. It answers from a snapshot of the seeded demo API; alert changes and saved views
last for the visit, the sandbox runs in the browser (a TypeScript port of the same scoring), and
uploads, retraining, admin changes and CSV exports need the full portal.

```bash
cd api && . .venv/bin/activate && python ../web/demo/export_data.py
```

```bash
cd web && npx vite build --config demo/vite.config.ts
```

The output is in `web/demo/dist`.

### Tests

```bash
cd api && . .venv/bin/activate && python -m pytest -q
```

35 tests cover feature generation (point-in-time correctness, windows, caps, calendar flags),
scoring (training beats the baseline, calibration, contributions sum to the model score, model
round trip, PSI, the sandbox port matching the original JavaScript RNG and formula), the alert
workflow (thresholds, actions, valid and invalid transitions, audit rows, idempotent generation)
and the API (auth, role and city scoping, KPI drill totals, backtest upload, DSA gate, hashed
ingestion, access log, retrain).

## Architecture

```
web/  Next.js 15 + TypeScript, Tailwind 4, Radix primitives (shadcn-style components), Recharts, MapLibre
api/  FastAPI, SQLAlchemy 2 (Postgres/PostGIS in Compose, SQLite for local dev), LightGBM + isotonic
      calibration, Redis pub/sub for the live feed (in-process fallback)
```

`web` proxies `/api/*` to the API (`API_URL`). The API keeps the model next to the data.

### Data model

Minimum tables from the brief: `agents`, `events`, `predictions`, `outcomes`, `alerts`,
`model_runs`. Added: `requests` (each cash-out request with the engine's pick and the rule's
counterfactual pick), `alert_events` (audit trail), `backtest_rows`, `tenants`, `users`,
`api_keys`, `data_sources`, `saved_views`, `access_log`, `meta` (demo clock, deployed model).
Locations are stored as `lat`/`lng`; PostGIS is in the Compose image for spatial queries later.

### Model

- Features (`rekwano/features.py`, shared by training, backtest, forecast and logging, always
  computed from events strictly before the query time): hours since last check-in and its status,
  30-day hold success and count, completed cash-outs in the last 3 hours (queue load), hour,
  weekday, payday window (25th to 2nd), amount, float band.
- LightGBM binary classifier; the most recent 20% of the training window fits an isotonic
  calibrator so probabilities are calibrated.
- Per-prediction contributions come from LightGBM's TreeSHAP (`pred_contrib`) and are grouped
  into the driver names shown in the UI.
- Baseline = the "last check-in" rule: predict cash if the newest check-in within 72 h said cash.
- Time-split backtest: train on earlier rows, test on later rows. Each training run stores its
  test rows, so the Model performance page shows the same views for seeded runs, retrains and
  uploaded CSVs.
- `POST /api/predict` logs every prediction it serves; `POST /api/outcomes` closes the loop;
  `POST /api/model/retrain` retrains from the event log and can deploy the new version.

`rekwano_backtest.py` (in `api/`) is a standalone script that builds the backtest CSV the portal
imports, from an event log or the portal database. The brief referred to an existing script of
that name that was not included with it, so this is a fresh implementation of the description:
gradient-boosted classifier, time split, last check-in baseline.

```bash
python rekwano_backtest.py --events app_events.csv --agents agents.csv --out backtest.csv
```

CSV columns: `ts, y, p_engine, p_baseline` (optional `agent_id, amount`). Upload real-log results
as **measured**; anything from demo data as **simulated**.

### The demo world

`python -m rekwano.seed` creates 150 agents (90 Gaborone, 60 Francistown, real area names,
generated shops) and 90 days of check-ins, requests and holds (about 96k events, 70k requests).
Cash availability follows time of day, weekday, the month-end payday window, amount vs float band,
a per-agent daily shock and queue depletion. For the first 60 days customers follow the last
check-in rule; models v1.0 and v1.1 are trained on those logs; from day 61 requests are routed by
the engine, with the rule's pick kept as a counterfactual sharing the same random draw; v1.2 is
retrained on everything up to yesterday and deployed.

## Security, privacy and governance

- **Auth.** Demo personas get short-lived HS256 tokens (`DEMO_AUTH=true`). For SSO set
  `DEMO_AUTH=false`, `OIDC_ISSUER` and `OIDC_AUDIENCE`; tokens are verified against the issuer's
  JWKS and roles and tenant are read from `OIDC_ROLES_CLAIM` (default `roles`) and
  `OIDC_TENANT_CLAIM` (default `tenant_id`).
- **Roles.** `ops_lead`, `data_team`, `area_manager` (scoped to one city), `admin`. Alert changes:
  ops lead, area manager, admin. Backtest upload, retrain, deploy: data team, admin.
- **Tenant isolation.** Every query is filtered by the token's tenant.
- **Botswana Data Protection Act 2024.** Data minimisation (no balances, PINs or wallet contents
  in the schema), customer IDs hashed with a keyed HMAC on arrival, an access log of every API
  call, per-tenant retention with a preview-then-purge job, and ingestion refused for a
  production tenant until a data-sharing agreement is recorded.
- **API keys** for event ingestion are stored as SHA-256 hashes and shown once.

## Configuration

| Variable | Default | |
|---|---|---|
| `DATABASE_URL` | `sqlite:///api/rekwano.db` | Postgres: `postgresql+psycopg://…` |
| `REDIS_URL` | unset | Enables Redis pub/sub for the live feed |
| `MODEL_DIR` | `api/models` | Model store (JSON: booster + calibration curve) |
| `DEMO_AUTH` | `true` | Demo personas; set `false` with SSO |
| `JWT_SECRET` | dev value | Signs demo tokens and keys customer-ID hashing. Change it. |
| `OIDC_ISSUER`, `OIDC_AUDIENCE` | unset | SSO |
| `FLAG_MAXIT_EMBED` | `true` | Max it embed view |
| `API_URL` (web) | `http://localhost:8000` | Where the web app proxies `/api` |
| `NEXT_PUBLIC_MAP_STYLE_URL` (web) | OpenStreetMap raster | Use your own tile service in production |

## Known limits

- The demo uses OpenStreetMap's public tile server; production needs its own tile provider
  (`NEXT_PUBLIC_MAP_STYLE_URL`). If tiles are blocked, the map still shows the agents on a plain
  background.
- Tables are created with `create_all`; add migrations (Alembic) before the first production tenant.
- Live predictions are logged for the routed agent only, so live accuracy over-represents
  high-probability agents; the page says so and points to the backtest.
- The drift panel compares the last 7 days of holds with the most recent quarter of the deployed
  model's training data. In the demo, `holds_30d` still drifts because engine routing started 30
  days earlier.
- Not built yet: an orchestrated retrain schedule, a full Max it integration (the embed view is a
  preview), and frontend unit tests (the UI was checked with Playwright at 1440 px and 390 px).

Orange Money's priorities are referenced only by the name of the Orange Money priorities brief;
no Orange confidential material is used.
