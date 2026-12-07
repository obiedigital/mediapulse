# adscan

A local tool that reads Botswana newspaper PDF editions and extracts every advertisement and every editorial mention of Orange, Mascom or BTC. It writes CSV files that the Orange Media Insights platform can load. The web platform stays static: adscan runs on your own machine and calls the Claude API for vision.

## Set up

```bash
python3 -m venv .venv-adscan
.venv-adscan/bin/pip install -e "adscan[test]"
cp .env.example .env        # then put your key in .env as ANTHROPIC_API_KEY=...
```

Run these from the repository root. `.env`, `inbox/` and `data/scraped/` are git-ignored, so the key, the newspaper PDFs and the crops never reach the repository.

## Use

```bash
# 1. Fixture tests first. They run adscan on the three Gazette samples in inbox/samples/.
.venv-adscan/bin/pytest adscan/tests

# 2. Extract the three sample issues and look at the table
.venv-adscan/bin/adscan run --samples
.venv-adscan/bin/adscan table

# 3. Review the queue in your browser (http://127.0.0.1:5055)
.venv-adscan/bin/adscan review

# 4. Export approved rows
.venv-adscan/bin/adscan export
```

- **Batch runs.** `adscan run` with no file names processes every PDF in `./inbox/`. It refuses to start until the live fixture tests have passed for the current prompt version and model; passing writes `data/scraped/.fixtures_passed.json`.
- **Single files and pages.** You can name files (`adscan run inbox/Mmegi_2026-12-04.pdf`) or limit pages (`--pages 4,7`).
- **Re-running.** A processed file is skipped unless you add `--force`.

## Input

- **Inbox.** Put legitimately obtained PDFs (e-paper subscriptions, publisher WhatsApp editions) in `./inbox/`. adscan does no web crawling.
- **File names.** The publication and issue date come from the file name, for example `Mmegi_2026-11-03.pdf` or `28_October_2026.pdf`. When the name lacks one, it is read from the masthead and running heads in the page text. `28_October_2026.pdf` resolves to The Botswana Gazette, 2026-10-28.
- **`config/publishers.yaml`** holds, for each publication: name and aliases, frequency, page size in mm, margins, column count, gutter and an optional rate card. Rate cards are empty; adscan never invents a price.
  - **Gazette grid.** The page size and the 5-column grid were measured from the 2026 e-editions. The top and bottom margins are assumptions, labelled in the file.
  - **Other titles.** Their sizes are left blank until you fill them in. Until then, area shares are taken over the whole page and `size_cols_cm` stays empty.
- **Optional fetcher.** `adscan fetch PUBLICATION YYYY-MM-DD` is off by default. It runs only when `config/adscan.yaml` has `fetcher.enabled: true` and that publisher has `permitted: true`. It downloads the single URL built from the publisher's `url_template`.

## Pipeline (per page)

1. **Render.** PyMuPDF renders the page at 150 dpi. The image is then resized to the size Claude processes, so the pixel boxes it returns map back exactly.
2. **Text hint.** Only *visible* text is used as a hint. adscan renders the page twice, once with the text layer removed, and keeps a line only if removing it changes the pixels where it sits. Text buried under images, off the page, or clipped to an unreadable sliver is dropped. This is how the 2009 layout text on 11 Nov 2026 p.27 is kept out. The image remains the source of truth.
3. **Skipping pages.** A page can be skipped without the full extraction call. That happens only when the text layer marks it as pure news (no ad cues, no telco names, plenty of text) and a cheap image check agrees: Claude Haiku 5.5 on a 1000-pixel thumbnail. Turn this off in `config/adscan.yaml` (`skip_check.enabled: false`) to send every page to the main model.
4. **Extraction.** One Claude Opus 5.5 call per page returns structured JSON validated against a strict schema (`adscan/schema.py`). Each region has a type, box, advertiser, brand, product or campaign, offer, call to action, language, telco names mentioned, sponsor logos, confidence and a one-line rationale. Editorial regions also carry per-telco mention type, sentiment and reason, any spokesperson, and a PR-driven flag.
5. **Attribution rules** are enforced in `adscan/rules.py`, whatever the model returned:
   - A telco is credited only when it is the advertiser. FNB's notice naming MyZaka, Orange Money and Smega stays an FNB ad, with the names in `telco_brands_mentioned`.
   - A sponsor logo inside someone else's ad, advertorial or article becomes a `sponsor_mention` record, never an ad for the sponsor.
   - Vacancies, tenders and statutory notices keep their own `region_type`, so the platform can apply the media reports' exclusion rule.
   - Publisher house ads become `region_type` = `other`, with the publisher as advertiser.
   - A record that quotes a year found only in the hidden text layer is flagged and sent to review.
6. **Size.** adscan computes the share of the printable page, a module (full page, half page, quarter page, eighth page, strip, front-page solus, below eighth) and columns × cm.
7. **Cost.** Cost comes only from a rate card entry for that module (`cost_basis` = "rate card lookup"). Otherwise the cost is empty and `cost_basis` is "unknown".
8. **Fingerprint.** Each ad crop gets a perceptual hash (`creative_hash`, a 256-bit pHash), so the same creative can be matched across issues and titles. Matching is done on Hamming distance between hashes. The crop is saved as a small JPEG thumbnail for internal review only; full pages are never exported.
9. **Review queue.** A record goes to `pending` if its confidence is below 0.8, it is a telco ad, it involves a cost lookup, or it carries a hidden-text warning. Every telco mention is also pending. Everything else is `auto_approved`. The review page shows the crop beside the fields, with Approve, Edit (save and approve) and Reject.

## Outputs (`./data/scraped/`)

- **`ads_YYYY-MM.csv`**: one row per approved ad. Columns: `source` ("adscan"), `publication`, `issue_date`, `page`, `region_type`, `advertiser`, `brand`, `product_or_campaign`, `product_group`, `offer_text`, `call_to_action`, `language`, `module`, `area_share`, `size_cols_cm`, `cost_ratecard_bwp`, `cost_basis`, `telco_brands_mentioned`, `creative_hash`, `confidence`, `review_status`, `crop_path`.
  - `product_group` uses the platform's own mapping: the placements CSV in `data/`, plus `config/product_groups.csv` if you export the mapping from the platform's editor. It applies to telco ads only.
- **`mentions_YYYY-MM.csv`**: one row per telco per approved editorial or advertorial item, plus sponsor mentions. Columns: `telco`, `names_as_printed`, `headline`, `byline`, `mention_type` (subject, quoted, passing or sponsor_mention), `region_type`, `host_advertiser`, `spokesperson`, `spokesperson_title`, `sentiment`, `sentiment_reason`, `pr_driven`, `pr_driven_reason`, `confidence`, `review_status`, `crop_path`.
- **`run_log.json`**: one entry per run. It lists files processed, pages, pages skipped and why, regions, ads, mentions, model calls (including responses served from cache), input and output tokens by model, and errors.
- **`adscan.db`** (SQLite) holds every record and the review state. **`cache/`** holds model responses keyed by image, hint, model and prompt version, so re-runs and test runs do not re-bill pages already read.

## Tests

- **`tests/test_offline.py`** needs no API key. It covers metadata, the hidden-text filter (on the samples), sizing, rate cards, attribution rules, the review queue, the review page, export, the batch guard and the disabled fetcher.
- **`tests/test_fixtures.py`** is the live fixture set. It skips without a key.
  - **11 Nov 2026 p.4:** an Orange Money / Max it full-page ad, offer "Send Orange Money for just P5".
  - **2 Dec 2026 p.7:** an Orange Music Talents full-page ad for the Francistown auditions on 5 Dec.
  - **2 Dec 2026 p.35:** an editorial with Tebogo Nadisah quoted, sentiment positive.
  - **28 Oct 2026 p.19:** an FNB ad naming MyZaka, Orange Money and Smega, with no telco credited as advertiser.
  - **2 Dec 2026 p.10:** BTC appears only as a sponsor mention.
  - **11 Nov 2026 p.24:** the Brand Paradox column, a passing MyZaka mention.
  - **11 Nov 2026 p.27:** nothing comes from the hidden 2009 text.

## Cost

- **Per page:** an extraction call sends about 4,700 image tokens plus the prompt and text hint, roughly 7,000 to 10,000 input tokens, and returns 1,500 to 4,000 output tokens. At Claude Opus 5.5 prices ($4 input, $20 output per million tokens) that is roughly $0.06 to $0.12 a page.
- **Per batch:** the seven fixture pages cost under $1. The three sample issues (120 pages) cost roughly $7 to $14, less with skipped pages.
- These are estimates from token counts. `run_log.json` records the actual tokens.
