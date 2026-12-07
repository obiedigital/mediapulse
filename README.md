# Orange Botswana Media Insights

An interactive insights platform for the Director of Marketing & Product and the brand, product, digital and PR managers at Orange Botswana. It covers **paid print press advertising** for Orange, Mascom and BTC from July to October 2026, valued at **published rate card**.

Built with Vite, React, TypeScript, Tailwind CSS and Recharts. The CSV is parsed with papaparse and the tests run on Vitest. The output is a static build with no backend.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (bases, parsing, quoted figures)
npm run build      # runs the tests, type-checks, then builds to dist/
npm run preview    # serve dist/ locally
```

`npm run build` runs `vitest run` first. If any of the three bases drifts from the agreed figures, the build fails. The agreed figures are Adjusted Mascom 139,444.56 / 158,277.20 / 130,844.56 / 160,214.92 and the rest are in `src/data/bases.test.ts`.

## Pages

| Page | What it answers |
|---|---|
| Executive summary | KPI tiles with RAG dots; 3 insights, 3 risks and opportunities, 3 actions, each with "So what" and "Now what" |
| Market share | 100% stacked share by month; spend shown as a point with a tables-to-charts range; month-on-month table |
| Competitors | Product group by brand and month; spend by publication; campaign timeline; filterable placements table |
| Trends and causes | One card per movement, with evidence on all three bases, likely cause and a confidence badge |
| Data quality | Reconciliation, every flagged row, known issues, extra checks, and the upload for a new month |
| Manager views | Brand, Product, Digital and PR tabs, each with a standing question, charts and actions |
| Proposed scorecard | Seven future KPIs with definition, chart, source and RAG rule |
| Learn | Method notes and five exercises on this dataset |

Global filters (month range, brand focus, basis) live in the URL hash, for example `#/market?from=2026-08&to=2026-10&brand=Mascom&basis=charts`, so you can copy a link to share a view. Every chart has a tooltip with exact values, a "Show data" table, CSV and PNG export, and a source line giving basis and months.

## The three bases

1. **Tables**: the sum of `cost_ratecard_bwp` by `brand_reported`, all rows.
2. **Charts**: the headline totals printed on each report's chart. These are hard-coded in `src/data/chartTotals.ts` and checked against the chart data inside the four decks. They have no row detail, so breakdowns under the Charts basis use the table rows, and the UI says so.
3. **Adjusted** (default): rows with `include_in_adjusted = yes`, grouped by `brand_adjusted`.

## Add a month

1. Prepare a CSV with exactly the same 14 columns as `data/orange_media_placements_jul_oct_2026.csv`.
2. Open **Data quality**, then go to **Extend the dataset** and choose the file.
3. The app checks the columns, the month format, the numbers and the `include_in_adjusted` values, and refuses any month already in the dataset.
4. If you have them, type in the report's chart totals. Without them, the Charts basis shows n/a for that month.
5. Review the reconciliation preview and click **Add to dataset**. Then widen the month filter.

Uploaded rows stay in your browser (localStorage) and are never sent anywhere. To make a month permanent for everyone, append its rows to the CSV in `data/`, add its chart totals to `src/data/chartTotals.ts`, add the expected totals to `src/data/bases.test.ts`, and rebuild.

## Data assumptions

- **Rate card, not spend.** Values are published rate-card prices. Actual spend after discounts is unknown.
- **Print only, paid only.** There is no radio, TV, outdoor, digital, social or earned media, and no sentiment. Share of spend is always called "share of print, paid spend" or "share of voice (print, paid)".
- **Orange's absence is unconfirmed.** The only Orange row is a vacancy advert that the report's own rule excludes. The monitoring may have missed Orange bookings.
- **Product groups are analyst groupings** (`product_group`), not categories from the reports. The same applies to the "digital services" and "product and offer" filters in Manager views.
- **RAG thresholds on the executive tiles** are analyst proposals and are labelled as such in the UI.
- **Report dates.** The year comes from the `month` column where `date_raw` has a typo (two rows say August 2027).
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
data/                    source CSV and the four reports (reports are for checking only)
src/data/                types, CSV parsing, the three bases, derived metrics, tests
src/state/               URL state and the data context (base + uploaded rows)
src/lib/                 formatting (P with separators), colours, CSV/PNG export
src/components/          layout, chart card, table, shared charts, upload
src/pages/               one file per page
```
