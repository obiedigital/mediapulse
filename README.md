# Orange Botswana Media Insights

An interactive insights platform for the Director of Marketing & Product and the brand, product, digital and PR managers at Orange Botswana. It covers **paid print press advertising** for Orange, Mascom and BTC from October 2025 to October 2026 (eleven reported months), valued at **published rate card**.

Built with Vite, React, TypeScript, Tailwind CSS and Recharts. The CSV is parsed with papaparse and the tests run on Vitest. The output is a static build with no backend.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (bases, parsing, quoted figures)
npm run build      # runs the tests, type-checks, then builds to dist/
npm run preview    # serve dist/ locally
```

`npm run build` runs `vitest run` first. The build fails if any of these drift: the 33 agreed Adjusted totals (brand by month), the tables and adjusted figures in the monthly summary file, the Charts basis values, the gap months, the June value-add effect (Orange June share 20.6% on, 0% off) or the figures quoted in the copy. The tests live in `src/data/bases.test.ts`.

## Pages

| Page | What it answers |
|---|---|
| Executive summary | KPI tiles with RAG dots; 3 insights, 3 risks and opportunities, 3 actions, each with "So what" and "Now what" |
| 11-month view | Spend by brand (lines) and share (100% stacked), annotated at Orange's exit and Mascom's rebrand; before/after comparison; competitive overlap heatmap |
| Market share | 100% stacked share by month; spend shown as a point with a tables-to-charts range; month-on-month table |
| Competitors | Product group by brand and month; spend by publication; campaign timeline; filterable placements table |
| Orange portfolio | Orange's own spend from October 2025 to June 2026, by product group, campaign and publication |
| Ads placed | The 67 press ads pictured on the July to October 2026 reports' "Print Overview" slides, each with its captioned insertions linked to placement rows; full-size view; placements with no pictured ad. Placement tables carry a "View" link to the ad |
| Trends and causes | One card per movement, with evidence on all three bases, likely cause and a confidence badge |
| Data quality | Reconciliation, known issues, the judgement-call toggles, every flagged row, the product group editor, and the upload for a new month |
| Manager views | Brand, Product, Digital and PR tabs, each with a standing question, charts and actions |
| Proposed scorecard | Seven future KPIs with definition, chart, source and RAG rule |
| Learn | Method notes and five exercises on this dataset |

Global filters (month range, brand focus, basis, and the two treatment toggles) live in the URL hash, for example `#/market?from=2026-04&to=2026-10&brand=Mascom&basis=charts&va=0&corp=excl`, so you can copy a link to share a view. Every chart has a tooltip with exact values, a "Show data" table, CSV and PNG export, and a source line giving basis and months.

## Data files

- `data/orange_media_placements_oct2025_oct2026.csv`: 442 placements, the single source for every row-based figure.
- `data/orange_media_monthly_summary_oct2025_oct2026.csv`: one row per month and brand. Supplies `report_headline_chart_bwp` for the Charts basis and `chart_valid`. The tests also check that the placements reproduce its table and adjusted columns.
- The four July to October 2026 decks are the source of the ad pictures. `python3 scripts/extract_ads.py` (needs `python-pptx` and `Pillow`) writes `public/ads/*.jpg` and `src/data/ads.json`; rerun it when a new deck is added to its `DECKS` list. Pictures are linked to placements by brand, month, publication and captioned date. Earlier months have no pictures because they came as PDFs. The seven PDF reports (October 2025 to June 2026) were not in this upload and are not in the repo.

## The three bases

1. **Tables**: the sum of `cost_ratecard_bwp` by `brand_reported`, all rows.
2. **Charts**: `report_headline_chart_bwp` from the summary file. May 2026 is invalid (its charts copy April) and is excluded from Charts totals and trends. Charts have no row detail, so breakdowns under the Charts basis use the table rows, and the UI says so.
3. **Adjusted** (default): rows with `include_in_adjusted = yes`, grouped by `brand_adjusted`.

## Coverage and treatment

- **Missing months.** No reports for February and March 2026. They appear as hatched "No report received" bands on every time axis: no zero bars, no lines through them, no interpolation, and no month-on-month change across them.
- **Treat June value-add as paid** (default on). The eight Orange placements in June 2026 are labelled "Value add" and may have been free. Turning the toggle off removes them, and Orange's June share falls from 20.6% to 0%.
- **Exclude corporate notices** (default off). Removes rows with `is_corporate = yes` (AGM, financial results, public notices, phonebook).
- **Product groups** are an analyst mapping. The Data quality page has an editor to re-group any campaign or classify the 11 Unclassified Orange rows. Changes are saved in the browser (localStorage) and can be exported as CSV. Product names are also cleaned for spelling in `src/data/productAliases.ts`.

## Add a month

1. Prepare a CSV with exactly the same 14 columns as `data/orange_media_placements_oct2025_oct2026.csv`: month, week, brand_reported, brand_adjusted, product_raw, product_group, is_corporate, publication, date_raw, size, cost_ratecard_bwp, quality_flag, include_in_adjusted, source.
2. Open **Data quality**, then the **Add a month** tab, and choose the file.
3. The app checks the columns, the month format, the numbers and the `include_in_adjusted` values, and refuses any month already in the dataset.
4. If you have them, type in the report's chart totals. Without them, the Charts basis shows n/a for that month.
5. Review the reconciliation preview and click **Add to dataset**. Then widen the month filter.

Uploaded rows stay in your browser (localStorage) and are never sent anywhere. If you skip a month in between, it shows as "No report received". To make a month permanent for everyone, append its rows to the placements CSV, add its rows to the monthly summary CSV (which supplies the chart totals), add the expected Adjusted totals to `src/data/bases.test.ts`, and rebuild.

## Data assumptions

- **Rate card, not spend.** Values are published rate-card prices. Actual spend after discounts is unknown.
- **Print only, paid only.** There is no radio, TV, outdoor, digital, social or earned media, and no sentiment. Share of spend is always called "share of print, paid spend" or "share of voice (print, paid)".
- **Orange's absence is unconfirmed.** The only Orange row is a vacancy advert that the report's own rule excludes. The monitoring may have missed Orange bookings.
- **Product groups are analyst groupings** (`product_group`), not categories from the reports. The same applies to the "digital services" and "product and offer" filters in Manager views.
- **RAG thresholds on the executive tiles** are analyst proposals and are labelled as such in the UI.
- **Report dates.** The year comes from the `month` column where `date_raw` has a typo (for example December 2025 rows dated 2026, and two rows dated August 2027).
- **Orange's exit.** Orange has no brand or product placements from July 2026. The reason is unknown and the monitoring may have missed bookings.
- No outcome data for Orange is available, so the platform makes no claim about effectiveness.

## Deploy

The build is static, and `base: './'` keeps every asset path relative, so `dist/` works from any folder.

- **Netlify:** connect the repo. `netlify.toml` sets `npm run build` and the `dist` folder. You can also drag `dist/` onto app.netlify.com/drop.
- **Vercel:** import the repo. `vercel.json` sets the build command and the output folder.
- **SharePoint:** run `npm run build` and upload the contents of `dist/` to a document library, then open `index.html`. Routing uses the URL hash, so no server rewrites are needed. If your tenant blocks script execution from libraries, host the files on an Azure Static Web App or similar and embed the page with the SharePoint Embed web part.

## Accessibility

The platform supports full keyboard navigation and includes a skip link, visible focus rings, ARIA tabs with arrow-key support, and `role="img"` charts with plain-language summaries. A "Show data" table is the accessible alternative for every chart. Text meets WCAG AA contrast. The brand orange (#FF7900) is kept for fills and accents, and an AA-safe darker orange is used for text. Legend labels are always dark grey.

## Project structure

```
data/                    placements CSV, monthly summary CSV, July to October 2026 decks
src/data/                types, CSV parsing, product aliases, summary loader, the three bases, metrics, tests
src/state/               URL state and the data context (base + uploaded rows)
src/lib/                 formatting (P with separators), colours, CSV/PNG export
src/components/          layout, chart card, table, shared charts, upload
src/pages/               one file per page
```

## adscan (local extraction tool)

`adscan/` is a separate Python tool that reads newspaper PDF editions on your own machine and extracts ads and telco editorial mentions with the Claude API, for loading into this platform. It keeps its key in `.env` and its output in `data/scraped/` (both git-ignored). See [adscan/README.md](adscan/README.md).
