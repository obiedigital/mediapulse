import { useMemo } from 'react';
import { useData } from '../state/DataContext';
import { BRANDS, NO_REPORT, type Brand } from '../data/types';
import { isBrand, type BasisRow } from '../data/bases';
import { fmtMonth, fmtMonthShort, fmtP, fmtPk } from '../lib/format';
import { downloadCsv } from '../lib/export';
import { SourceNote } from './ui';
import { useBreakdownNote } from './charts';

const EXCLUDED = /^Excluded/;

function shade(brand: Brand, v: number, max: number): { bg: string; fg: string } {
  if (v <= 0) return { bg: 'transparent', fg: '#9A9A9A' };
  const t = Math.max(0.15, Math.min(1, v / max));
  if (brand === 'Orange') {
    const a = 0.18 + t * 0.82;
    return { bg: `rgba(255,121,0,${a.toFixed(2)})`, fg: a > 0.6 ? '#000' : '#111' };
  }
  const base = brand === 'Mascom' ? [58, 58, 58] : [138, 138, 138];
  const a = 0.15 + t * 0.85;
  return { bg: `rgba(${base.join(',')},${a.toFixed(2)})`, fg: a > 0.55 && brand === 'Mascom' ? '#fff' : '#111' };
}

/** Product group x brand x month heatmap, as an accessible HTML table. */
export function OverlapHeatmap({ rows }: { rows: BasisRow[] }) {
  const { selMonths, reported, brand: focus } = useData();
  const note = useBreakdownNote();
  const brands = focus === 'all' ? BRANDS : [focus];
  const { groups, cell, max } = useMemo(() => {
    const cell = new Map<string, number>();
    const totals = new Map<string, number>();
    for (const r of rows) {
      if (!isBrand(r.brand) || EXCLUDED.test(r.product_group)) continue;
      const k = `${r.product_group}|${r.brand}|${r.month}`;
      cell.set(k, (cell.get(k) ?? 0) + r.cost);
      totals.set(r.product_group, (totals.get(r.product_group) ?? 0) + r.cost);
    }
    const groups = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g);
    return { groups, cell, max: Math.max(1, ...cell.values()) };
  }, [rows]);

  const exportRows = groups.flatMap((g) => brands.map((b) => {
    const o: Record<string, string | number> = { group: g, brand: b };
    for (const m of selMonths) o[m] = reported.has(m) ? Math.round((cell.get(`${g}|${b}|${m}`) ?? 0) * 100) / 100 : NO_REPORT;
    return o;
  }));

  return (
    <figure className="rounded-lg border border-neutral-200 bg-white p-5 sm:p-6" aria-labelledby="heatmap-title">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <figcaption id="heatmap-title" className="text-base font-semibold tracking-tight text-ink">Competitive overlap by product group</figcaption>
          <p className="mt-1 max-w-3xl text-sm text-neutral-600">Each cell is one brand&rsquo;s spend on a product group in a month. Darker means more. Read down a group to see where Orange was present or absent against a competitor push.</p>
        </div>
        <button type="button" className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium hover:border-ink" onClick={() => downloadCsv('competitive-overlap', exportRows, [{ key: 'group', label: 'Product group' }, { key: 'brand', label: 'Brand' }, ...selMonths.map((m) => ({ key: m, label: fmtMonth(m) }))])}>CSV</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] border-separate border-spacing-0 text-xs">
          <caption className="sr-only">Spend by product group, brand and month. Months with no report are marked.</caption>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 bg-white py-2 pr-3 text-left font-semibold text-neutral-700">Product group</th>
              <th scope="col" className="sticky left-[150px] z-10 bg-white py-2 pr-3 text-left font-semibold text-neutral-700">Brand</th>
              {selMonths.map((m) => <th key={m} scope="col" className="whitespace-nowrap px-1 py-2 text-center font-semibold text-neutral-700">{fmtMonthShort(m)}</th>)}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => brands.map((b, bi) => (
              <tr key={g + b}>
                {bi === 0 && (
                  <th scope="rowgroup" rowSpan={brands.length} className="sticky left-0 z-10 w-[150px] border-t border-neutral-200 bg-white py-1 pr-3 text-left align-top text-[13px] font-semibold text-ink">{g}</th>
                )}
                <th scope="row" className={`sticky left-[150px] z-10 bg-white py-1 pr-3 text-left font-normal text-neutral-700 ${bi === 0 ? 'border-t border-neutral-200' : ''}`}>{b}</th>
                {selMonths.map((m) => {
                  if (!reported.has(m)) {
                    return <td key={m} className={`px-0.5 py-0.5 ${bi === 0 ? 'border-t border-neutral-200' : ''}`}><div className="flex h-7 items-center justify-center rounded-sm bg-[repeating-linear-gradient(45deg,#FAFAFA,#FAFAFA_3px,#E2E2E2_3px,#E2E2E2_5px)]" title={`${fmtMonth(m)}: ${NO_REPORT}`}><span className="sr-only">{NO_REPORT}</span></div></td>;
                  }
                  const v = cell.get(`${g}|${b}|${m}`) ?? 0;
                  const { bg, fg } = shade(b, v, max);
                  return (
                    <td key={m} className={`px-0.5 py-0.5 ${bi === 0 ? 'border-t border-neutral-200' : ''}`}>
                      <div className="flex h-7 items-center justify-center rounded-sm tabular" style={{ background: bg, color: fg, border: v > 0 ? 'none' : '1px solid #F0F0F0' }} title={`${g}, ${b}, ${fmtMonth(m)}: ${fmtP(v, 2)}`}>
                        {v > 0 ? fmtPk(v) : <span aria-label="none">&middot;</span>}
                      </div>
                    </td>
                  );
                })}
              </tr>
            )))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-neutral-700">Hatched columns: {NO_REPORT}. Excluded items (vacancies, tender notices) are left out. Product groups are analyst groupings and can be edited on the Data quality page.</p>
      <SourceNote note={note} />
    </figure>
  );
}
