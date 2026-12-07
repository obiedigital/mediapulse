import { useMemo, type ReactNode } from 'react';
import { useData } from '../state/DataContext';
import { prepareRows, reconciliation, round2, shareOf, totalsByBasis, type ReconRow } from '../data/bases';
import { SUMMARY, INVALID_CHART_MONTHS } from '../data/summary';
import { BRANDS, NO_REPORT, type Placement } from '../data/types';
import { DataTable } from '../components/DataTable';
import { AssumptionTag, Card, PageHeader, SectionTitle, SourceNote, Tabs } from '../components/ui';
import { UploadMonth } from '../components/UploadMonth';
import { GroupEditor } from '../components/GroupEditor';
import { downloadCsv, type Column } from '../lib/export';
import { fmtMonth, fmtP, fmtPct, fmtPctSigned, fmtPSigned } from '../lib/format';

const FLAG_MEANING: Record<string, string> = {
  duplicate_row: 'Same ad listed twice in the same week. Second copy removed from Adjusted.',
  duplicate_week: 'October 2026 Mascom week 2 repeats week 1 line for line. Week 2 removed.',
  misfiled_brand: 'Mascom ad listed on a BTC slide. Moved to Mascom in Adjusted.',
  excluded_by_report_rule: 'Vacancies and Orange’s December 2025 tender notices. The reports say these are excluded; removed from Adjusted.',
  value_add_ambiguous: 'All eight Orange placements in June 2026 are labelled “Value add” and may be free bonus placements. Kept as paid by default; use the toggle.',
  date_suspect: 'Orange “OM-Access Bank”, Daily News, November 2025 week 4 repeats the week 2 date; the scan shows 25 November. Kept.',
};

type TabId = 'recon' | 'flags' | 'groups' | 'upload';
const TABS: { id: TabId; label: string }[] = [
  { id: 'recon', label: 'Reconciliation and issues' },
  { id: 'flags', label: 'Flagged rows' },
  { id: 'groups', label: 'Product groups' },
  { id: 'upload', label: 'Add a month' },
];

function Issue({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <h3 className="font-semibold text-ink">{title}</h3>
      <div className="mt-2 text-sm leading-relaxed text-neutral-700">{children}</div>
    </Card>
  );
}

export function DataQuality() {
  const { rows, rawRows, chartTotals, months, reported, url, setUrl, opts } = useData();
  const tab = (TABS.find((t) => t.id === url.tab)?.id ?? 'recon') as TabId;
  const gaps = months.filter((m) => !reported.has(m));

  const recon = useMemo(() => reconciliation(rows, chartTotals, months), [rows, chartTotals, months]);
  type RR = (ReconRow | (Omit<ReconRow, 'brand'> & { brand: 'Market' })) & { stated: number | null; note: string };
  const reconWithMarket = useMemo(() => {
    const out: RR[] = [];
    for (const m of months.filter((x) => reported.has(x))) {
      const rs = recon.filter((r) => r.month === m);
      const note = INVALID_CHART_MONTHS[m] ? `Chart invalid: ${INVALID_CHART_MONTHS[m]}` : '';
      for (const r of rs) out.push({ ...r, stated: SUMMARY.find((s) => s.month === m && s.brand === r.brand)?.statedWeekly ?? null, note });
      const tables = round2(rs.reduce((s, r) => s + r.tables, 0));
      const chartsVals = rs.map((r) => r.charts);
      const charts = chartsVals.some((c) => c === null) ? null : round2(chartsVals.reduce<number>((s, c) => s + (c ?? 0), 0));
      const adjusted = round2(rs.reduce((s, r) => s + r.adjusted, 0));
      const stated = SUMMARY.filter((s) => s.month === m);
      out.push({
        month: m, brand: 'Market', tables, charts, adjusted,
        chartsVsTables: charts === null ? null : round2(charts - tables),
        chartsVsTablesPct: charts === null || !tables ? null : (charts - tables) / tables,
        adjustedVsTables: round2(adjusted - tables),
        adjustedVsTablesPct: tables ? (adjusted - tables) / tables : null,
        stated: stated.length === 3 ? round2(stated.reduce((s, x) => s + x.statedWeekly, 0)) : null,
        note,
      });
    }
    return out;
  }, [recon, months, reported]);

  // Chart vs table gaps beyond P1,000 (source tables, all rows).
  const bigGaps = useMemo(() => reconciliation(rawRows, chartTotals, months).filter((r) => r.chartsVsTables !== null && Math.abs(r.chartsVsTables) > 1000), [rawRows, chartTotals, months]);

  // Value-add toggle effect, computed from raw rows regardless of the current setting.
  const vaOn = totalsByBasis(prepareRows(rawRows, { ...opts, valueAddPaid: true }), 'adjusted', chartTotals, ['2026-06'], reported)['2026-06'];
  const vaOff = totalsByBasis(prepareRows(rawRows, { ...opts, valueAddPaid: false }), 'adjusted', chartTotals, ['2026-06'], reported)['2026-06'];
  const corp = rawRows.filter((r) => r.is_corporate && r.include);

  const flagged = rawRows.filter((r) => r.quality_flag);
  const dateIssues = rawRows.filter((r) => r.dateMismatch);
  const priceConflicts = useMemo(() => {
    const g = new Map<string, Placement[]>();
    for (const r of rawRows) {
      const k = [r.brand_reported, r.product_clean, r.publication, r.date_raw, r.size.toLowerCase()].join('|');
      g.set(k, [...(g.get(k) ?? []), r]);
    }
    return [...g.values()].filter((x) => x.length > 1 && new Set(x.map((r) => r.cost)).size > 1).flat();
  }, [rawRows]);
  const possibleDupes = useMemo(() => {
    const g = new Map<string, Placement[]>();
    for (const r of rawRows.filter((x) => x.include)) {
      const k = [r.brand_adjusted, r.product_clean, r.publication, r.date_raw.replace(/\s+/g, ' '), r.size.toLowerCase(), r.cost].join('|');
      g.set(k, [...(g.get(k) ?? []), r]);
    }
    return [...g.values()].filter((x) => x.length > 1);
  }, [rawRows]);

  const reconCols: Column<RR>[] = [
    { key: 'month', label: 'Month', format: (v) => fmtMonth(String(v)) },
    { key: 'brand', label: 'Brand', format: (v) => (v === 'Market' ? 'Market total' : String(v)) },
    { key: 'tables', label: 'Tables', align: 'right', format: (v) => fmtP(v as number, 2) },
    { key: 'stated', label: 'Stated weekly totals', align: 'right', format: (v) => fmtP(v as number | null, 2) },
    { key: 'charts', label: 'Charts', align: 'right', format: (v, r) => (v === null ? (r.note ? 'invalid' : 'n/a') : fmtP(v as number, 2)) },
    { key: 'adjusted', label: 'Adjusted', align: 'right', format: (v) => fmtP(v as number, 2) },
    { key: 'chartsVsTables', label: 'Charts − tables (P)', align: 'right', format: (v) => (v === null ? 'n/a' : fmtP(v as number, 2)) },
    { key: 'chartsVsTablesPct', label: 'Charts vs tables', align: 'right', format: (v) => fmtPctSigned(v as number | null) },
    { key: 'adjustedVsTables', label: 'Adjusted − tables (P)', align: 'right', format: (v) => fmtP(v as number, 2) },
    { key: 'adjustedVsTablesPct', label: 'Adjusted vs tables', align: 'right', format: (v) => fmtPctSigned(v as number | null) },
  ];
  const rowCols: Column<Placement>[] = [
    { key: 'month', label: 'Month', format: (v) => fmtMonth(String(v)) },
    { key: 'week', label: 'Wk', align: 'right' },
    { key: 'brand_reported', label: 'Reported as' },
    { key: 'brand_adjusted', label: 'Adjusted to' },
    { key: 'product_clean', label: 'Product' },
    { key: 'publication', label: 'Publication' },
    { key: 'date_raw', label: 'Date (as printed)' },
    { key: 'cost', label: 'Rate card', align: 'right', format: (v) => fmtP(v as number, 2) },
    { key: 'quality_flag', label: 'Flag', format: (v) => String(v).replace(/_/g, ' ') },
    { key: 'include', label: 'In Adjusted', format: (v) => (v ? 'yes' : 'no') },
    { key: 'source', label: 'Source' },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Data quality"
        title="How far to trust the numbers"
        intro={<p>The monthly reports give two totals that rarely agree: the sum of the placement tables and the figure on the headline charts. The Adjusted basis starts from the tables and removes known errors. This page shows every gap, every correction and every judgement call.</p>}
      />
      <Tabs tabs={TABS} value={tab} onChange={(t) => setUrl({ tab: t })} label="Data quality sections" />
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'recon' && (
          <>
            <div className="mb-6 rounded-lg border border-dashed border-neutral-400 bg-neutral-50 p-4 text-sm text-neutral-800">
              <strong className="text-ink">{NO_REPORT}:</strong> {gaps.map((m) => fmtMonth(m)).join(' and ')}. These months are shown as blank bands on every time axis. Nothing is interpolated, and no month-on-month change is calculated across them.
            </div>
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-ink">Reconciliation: tables vs charts vs adjusted</h2>
                  <p className="mt-1 text-sm text-neutral-600">Gaps are measured against the tables total. Stated weekly totals are the sums the reports print under each week.</p>
                </div>
                <button type="button" className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium hover:border-ink" onClick={() => downloadCsv('reconciliation', reconWithMarket, reconCols)}>CSV</button>
              </div>
              <div className="mt-4"><DataTable rows={reconWithMarket} columns={reconCols} caption="Reconciliation of tables, charts and adjusted totals" rowKey={(r) => r.month + r.brand} maxHeight={560} /></div>
              <SourceNote basis="All three bases, current treatment toggles" months={months} />
            </Card>

            <SectionTitle>Known issues</SectionTitle>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <Issue title="February and March 2026 missing">No reports were received for these two months. Totals for any range that spans them cover fewer months; averages use reported months only.</Issue>
              <Issue title="May 2026 headline charts copy April">The May report&rsquo;s headline charts repeat April&rsquo;s figures (chart_valid = no). On the Charts basis May is shown as invalid and left out of totals and trends.</Issue>
              <Issue title="Report arithmetic errors">
                <ul className="list-disc space-y-1 pl-5">
                  <li>October 2025, Orange week 5: stated {fmtP(22835.9, 2)}; the lines sum to {fmtP(22381.9, 2)}.</li>
                  <li>May 2026, Mascom weeks 4 and 5: stated {fmtP(59561.28, 2)} each (copied from April); the lines sum to {fmtP(28368.64, 2)} and {fmtP(29203.64, 2)}.</li>
                  <li>January 2026: the overall slide says Mascom {fmtP(142249.56, 2)}; its own chart and tables say {fmtP(125524.28, 2)}.</li>
                </ul>
              </Issue>
              <Issue title={`Chart vs table gaps above P1,000 (${bigGaps.length})`}>
                <ul className="list-disc space-y-1 pl-5">
                  {bigGaps.map((g) => <li key={g.month + g.brand}>{fmtMonth(g.month)}, {g.brand}: charts {fmtPSigned(g.chartsVsTables)} against the tables</li>)}
                </ul>
              </Issue>
              <Issue title="October 2026 Mascom week 2 copies week 1">Four placements (MyZaka in Mmegi, The Voice and Weekend Post; KYC Update in Sunday Standard) appear in both weeks with the same dates. Week 2 is removed from Adjusted.</Issue>
              <Issue title="Ads from 2 to 4 October 2026 are missing">No placements are dated 2 to 4 October 2026 for any brand. October totals on every basis are likely understated.</Issue>
              <Issue title="Chart-only categories">Some July to October 2026 chart totals include categories that never appear in the tables: Manifesto {fmtP(50040)}, New Look Same Reason {fmtP(38830)}, BTCS6 {fmtP(37028)}, Digital Influencers {fmtP(19335)} and Access Internet {fmtP(8980)}.</Issue>
              <Issue title="An empty pie chart">One report carries a pie chart titled BWP424,885.72 with no data behind it. The figure matches no total on any basis and is ignored.</Issue>
              <Issue title="Vacancies and tender notices">The reports say these are excluded, yet some charts include them: Orange&rsquo;s September 2026 vacancy ({fmtP(9210)}) and its December 2025 tender notices ({fmtP(24966.27, 2)}), plus two Mascom vacancies. All are removed from Adjusted.</Issue>
            </div>

            <SectionTitle>Judgement calls you can change</SectionTitle>
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <h3 className="font-semibold text-ink">June 2026 value-add</h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700">All eight Orange placements in June 2026 are labelled &ldquo;Value add&rdquo; and may be free bonus placements worth {fmtP(rawRows.filter((r) => r.flag === 'value_add_ambiguous').reduce((s, r) => s + r.cost, 0), 2)} at rate card.</p>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-md bg-neutral-50 p-3"><dt className="text-xs text-neutral-600">Orange June share, treated as paid</dt><dd className="mt-1 text-xl font-semibold tabular">{fmtPct(shareOf(vaOn, 'Orange'))}</dd></div>
                  <div className="rounded-md bg-neutral-50 p-3"><dt className="text-xs text-neutral-600">Orange June share, excluded</dt><dd className="mt-1 text-xl font-semibold tabular">{fmtPct(shareOf(vaOff, 'Orange'))}</dd></div>
                </dl>
                <label className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-ink">
                  <input type="checkbox" className="h-4 w-4 accent-[#FF7900]" checked={url.valueAdd} onChange={(e) => setUrl({ valueAdd: e.target.checked })} />
                  Treat June value-add as paid (currently {url.valueAdd ? 'on' : 'off'})
                </label>
              </Card>
              <Card>
                <h3 className="font-semibold text-ink">Corporate notices</h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700">{corp.length} placements are statutory or corporate notices (AGM, financial results, public notices, phonebook): {BRANDS.map((b) => `${b} ${fmtP(corp.filter((r) => r.brand_adjusted === b).reduce((s, r) => s + r.cost, 0))}`).join(', ')}. They are paid print, but they say little about marketing intent.</p>
                <label className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-ink">
                  <input type="checkbox" className="h-4 w-4 accent-[#FF7900]" checked={url.exclCorp} onChange={(e) => setUrl({ exclCorp: e.target.checked })} />
                  Exclude corporate notices (currently {url.exclCorp ? 'excluded' : 'included'})
                </label>
              </Card>
            </div>

            <SectionTitle>Further checks found while building this platform</SectionTitle>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <Issue title={`Possible duplicates left in Adjusted (${possibleDupes.length})`}>
                <p>Included rows that match on brand, product, title, date, size and price.</p>
                <ul className="mt-2 list-disc pl-5 text-neutral-800">
                  {possibleDupes.map((g) => <li key={g[0].id}>{g[0].brand_adjusted} {g[0].product_clean}, {g[0].publication}, {g[0].date_raw}: {g.length} rows at {fmtP(g[0].cost, 2)} ({g.map((r) => r.source).join('; ')})</li>)}
                </ul>
              </Issue>
              <Issue title={`Dates that do not match the report month (${dateIssues.length})`}>
                <p>These rows keep their report month. The timeline uses the report year.</p>
                <ul className="mt-2 list-disc pl-5 text-neutral-800">
                  {dateIssues.map((r) => <li key={r.id}>{r.brand_reported} {r.product_clean}, {r.publication}: &ldquo;{r.date_raw}&rdquo; in the {fmtMonth(r.month)} report</li>)}
                </ul>
              </Issue>
              <Issue title={`Same ad, different price (${priceConflicts.length} rows)`}>
                <p>Same brand, product, title, date and size but different rate-card values. Both are kept.</p>
                <ul className="mt-2 list-disc pl-5 text-neutral-800">
                  {priceConflicts.map((r) => <li key={r.id}>{r.product_clean}, {r.publication}, {r.date_raw}, {r.size}: {fmtP(r.cost, 2)}</li>)}
                </ul>
              </Issue>
            </div>
            <AssumptionTag>These further checks are not flagged in the source CSV and are not corrected in any basis.</AssumptionTag>
          </>
        )}

        {tab === 'flags' && (
          <>
            <h2 className="mb-3 text-base font-semibold text-ink">Every flagged row ({flagged.length})</h2>
            <ul className="mb-4 space-y-1.5 text-sm text-neutral-700">
              {Object.entries(FLAG_MEANING).map(([k, v]) => {
                const f = flagged.filter((r) => r.flag === k);
                return <li key={k}><strong className="text-ink">{k.replace(/_/g, ' ')}</strong> ({f.length}, {fmtP(f.reduce((s, r) => s + r.cost, 0), 2)}): {v}</li>;
              })}
            </ul>
            <DataTable rows={flagged} columns={rowCols} caption="Flagged rows" rowKey={(r) => r.id} searchable />
          </>
        )}

        {tab === 'groups' && <GroupEditor />}
        {tab === 'upload' && <UploadMonth />}
      </div>
    </>
  );
}
