import { useMemo } from 'react';
import { useData } from '../state/DataContext';
import { reconciliation, round2, type ReconRow } from '../data/bases';
import type { Placement } from '../data/types';
import { DataTable } from '../components/DataTable';
import { AssumptionTag, Card, PageHeader, SectionTitle, SourceNote } from '../components/ui';
import { UploadMonth } from '../components/UploadMonth';
import { downloadCsv, type Column } from '../lib/export';
import { fmtMonth, fmtP, fmtPctSigned } from '../lib/format';

const FLAG_MEANING: Record<string, string> = {
  duplicate_row: 'Same ad listed twice in the same week. Second copy removed.',
  duplicate_week: 'October Mascom week 2 repeats week 1 line for line. Week 2 removed.',
  excluded_by_report_rule: 'Vacancy advert. The report says vacancies are excluded, yet its chart includes it.',
  misfiled: 'Mascom ad listed on a BTC slide. Moved to Mascom in the Adjusted basis.',
};

export function DataQuality() {
  const { rows, chartTotals, months } = useData();
  const recon = useMemo(() => reconciliation(rows, chartTotals, months), [rows, chartTotals, months]);
  const reconWithMarket = useMemo(() => {
    const out: (ReconRow | (Omit<ReconRow, 'brand'> & { brand: 'Market' }))[] = [];
    for (const m of months) {
      const rs = recon.filter((r) => r.month === m);
      out.push(...rs);
      const tables = round2(rs.reduce((s, r) => s + r.tables, 0));
      const chartsVals = rs.map((r) => r.charts);
      const charts = chartsVals.some((c) => c === null) ? null : round2(chartsVals.reduce<number>((s, c) => s + (c ?? 0), 0));
      const adjusted = round2(rs.reduce((s, r) => s + r.adjusted, 0));
      out.push({
        month: m, brand: 'Market', tables, charts, adjusted,
        chartsVsTables: charts === null ? null : round2(charts - tables),
        chartsVsTablesPct: charts === null || !tables ? null : (charts - tables) / tables,
        adjustedVsTables: round2(adjusted - tables),
        adjustedVsTablesPct: tables ? (adjusted - tables) / tables : null,
      });
    }
    return out;
  }, [recon, months]);

  const flagged = rows.filter((r) => r.quality_flag);
  const dateIssues = rows.filter((r) => r.dateMismatch);
  const priceConflicts = useMemo(() => {
    const groups = new Map<string, Placement[]>();
    for (const r of rows) {
      const k = [r.brand_reported, r.product_clean, r.publication, r.date_raw, r.size.toLowerCase()].join('|');
      groups.set(k, [...(groups.get(k) ?? []), r]);
    }
    return [...groups.values()].filter((g) => g.length > 1 && new Set(g.map((r) => r.cost)).size > 1).flat();
  }, [rows]);

  const possibleDupes = useMemo(() => {
    const groups = new Map<string, Placement[]>();
    for (const r of rows.filter((x) => x.include)) {
      const k = [r.brand_adjusted, r.product_clean, r.publication, r.date_raw.replace(/\s+/g, ' '), r.size.toLowerCase(), r.cost].join('|');
      groups.set(k, [...(groups.get(k) ?? []), r]);
    }
    return [...groups.values()].filter((g) => g.length > 1);
  }, [rows]);

  type RR = (typeof reconWithMarket)[number];
  const reconCols: Column<RR>[] = [
    { key: 'month', label: 'Month', format: (v) => fmtMonth(String(v)) },
    { key: 'brand', label: 'Brand', format: (v) => (v === 'Market' ? 'Market total' : String(v)) },
    { key: 'tables', label: 'Tables', align: 'right', format: (v) => fmtP(v as number, 2) },
    { key: 'charts', label: 'Charts', align: 'right', format: (v) => fmtP(v as number | null, 2) },
    { key: 'adjusted', label: 'Adjusted', align: 'right', format: (v) => fmtP(v as number, 2) },
    { key: 'chartsVsTables', label: 'Charts − tables (P)', align: 'right', format: (v) => (v === null ? 'n/a' : fmtP(v as number, 2)) },
    { key: 'chartsVsTablesPct', label: 'Charts vs tables (%)', align: 'right', format: (v) => fmtPctSigned(v as number | null) },
    { key: 'adjustedVsTables', label: 'Adjusted − tables (P)', align: 'right', format: (v) => fmtP(v as number, 2) },
    { key: 'adjustedVsTablesPct', label: 'Adjusted vs tables (%)', align: 'right', format: (v) => fmtPctSigned(v as number | null) },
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
    { key: 'source_slide', label: 'Slide', align: 'right' },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Data quality"
        title="How far to trust the numbers"
        intro={<p>The monthly reports give two totals that rarely agree: the sum of the placement tables and the headline figure on the charts. The Adjusted basis starts from the tables and removes known errors. This page shows every gap and every correction.</p>}
      />

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-ink">Reconciliation: tables vs charts vs adjusted</h2>
            <p className="mt-1 text-sm text-neutral-600">Gaps are measured against the tables total.</p>
          </div>
          <button type="button" className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium hover:border-ink" onClick={() => downloadCsv('reconciliation', reconWithMarket, reconCols)}>CSV</button>
        </div>
        <div className="mt-4"><DataTable rows={reconWithMarket} columns={reconCols} caption="Reconciliation of tables, charts and adjusted totals" rowKey={(r) => r.month + r.brand} /></div>
        <SourceNote basis="All three bases" months={months} />
      </Card>

      <SectionTitle>Known issues</SectionTitle>
      <div className="grid gap-4 md:grid-cols-2">
        {[
          ['October Mascom week 2 copies week 1', 'Four placements (MyZaka in Mmegi, The Voice and Weekend Post; KYC Update in Sunday Standard) appear in both weeks with the same dates. Week 2 is removed from the Adjusted basis.'],
          ['Ads from 2 to 4 October are missing', 'No placements are dated 2 to 4 October for any brand. October totals on every basis are likely understated.'],
          ['Chart-only categories', <>Some chart totals include categories that never appear in the placement tables: Manifesto {fmtP(50040)}, New Look Same Reason {fmtP(38830)}, BTCS6 {fmtP(37028)}, Digital Influencers {fmtP(19335)} and Access Internet {fmtP(8980)}. These explain much of the gap between charts and tables.</>],
          ['An empty pie chart', 'One report carries a pie chart titled BWP424,885.72 with no data behind it. The figure matches no total on any basis and is ignored.'],
          ['Vacancy ad included against the report’s own rule', <>The September report says vacancy adverts are excluded, yet its Orange chart shows the {fmtP(9210)} vacancy ad in The Monitor. It is excluded from the Adjusted basis, which leaves Orange at zero.</>],
          ['Misfiled and duplicated rows', 'A New Mascom ad sits on a BTC slide in October, and three Own Your Mark ads are listed twice. All are corrected in the Adjusted basis.'],
        ].map(([t, d]) => (
          <Card key={String(t)}>
            <h3 className="font-semibold text-ink">{t}</h3>
            <p className="mt-2 text-sm leading-relaxed text-neutral-700">{d}</p>
          </Card>
        ))}
      </div>

      <SectionTitle>Every flagged row ({flagged.length})</SectionTitle>
      <ul className="mb-4 space-y-1 text-sm text-neutral-700">
        {Object.entries(FLAG_MEANING).map(([k, v]) => (
          <li key={k}><strong className="text-ink">{k.replace(/_/g, ' ')}</strong> ({flagged.filter((r) => r.quality_flag === k).length}, {fmtP(flagged.filter((r) => r.quality_flag === k).reduce((s, r) => s + r.cost, 0), 2)}): {v}</li>
        ))}
      </ul>
      <DataTable rows={flagged} columns={rowCols} caption="Flagged rows" rowKey={(r) => r.id} />

      <SectionTitle>Further checks found while building this platform</SectionTitle>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card>
          <h3 className="font-semibold text-ink">Possible duplicates left in Adjusted ({possibleDupes.length})</h3>
          <p className="mt-2 text-sm text-neutral-700">Included rows that match on brand, product, title, date, size and price.</p>
          <ul className="mt-2 list-disc pl-5 text-sm text-neutral-800">
            {possibleDupes.map((g) => <li key={g[0].id}>{g[0].brand_adjusted} {g[0].product_clean}, {g[0].publication}, {g[0].date_raw}: {g.length} rows at {fmtP(g[0].cost, 2)} (slides {g.map((r) => r.source_slide).join(', ')}{g.some((r) => r.quality_flag) ? `; one flagged ${g.find((r) => r.quality_flag)!.quality_flag}` : ''})</li>)}
          </ul>
        </Card>
        <Card>
          <h3 className="font-semibold text-ink">Dates that do not match the report month ({dateIssues.length})</h3>
          <p className="mt-2 text-sm text-neutral-700">These rows keep their report month. The timeline uses the report year.</p>
          <ul className="mt-2 list-disc pl-5 text-sm text-neutral-800">
            {dateIssues.map((r) => <li key={r.id}>{r.brand_reported} {r.product_clean}, {r.publication}: &ldquo;{r.date_raw}&rdquo; in the {fmtMonth(r.month)} report</li>)}
          </ul>
        </Card>
        <Card>
          <h3 className="font-semibold text-ink">Same ad, different price ({priceConflicts.length} rows)</h3>
          <p className="mt-2 text-sm text-neutral-700">Rows with the same brand, product, title, date and size but different rate-card values. Both are kept; one may be a duplicate or a different position.</p>
          <ul className="mt-2 list-disc pl-5 text-sm text-neutral-800">
            {priceConflicts.map((r) => <li key={r.id}>{r.product_clean}, {r.publication}, {r.date_raw}, {r.size}: {fmtP(r.cost, 2)}</li>)}
          </ul>
        </Card>
      </div>
      <AssumptionTag>These further checks are not flagged in the source CSV and are not corrected in any basis.</AssumptionTag>

      <SectionTitle>Extend the dataset</SectionTitle>
      <UploadMonth />
    </>
  );
}
