import { useMemo } from 'react';
import { Bar, CartesianGrid, ComposedChart, Legend, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts';
import { useData } from '../state/DataContext';
import { monthRows } from '../data/insights';
import { BASIS_LABEL, BRANDS, type Brand } from '../data/types';
import { pctChange, sourceRange } from '../data/bases';
import { BRAND_COLOR, INK, ORANGE, RANGE_GREY } from '../lib/colors';
import { fmtMonth, fmtMonthShort, fmtP, fmtPctSigned, fmtPk } from '../lib/format';
import { ChartCard } from '../components/ChartCard';
import { ChartTooltip } from '../components/ChartTooltip';
import { ShareStack } from '../components/ShareStack';
import { HatchDefs, statusAreas, statusText, monthAxisProps } from '../components/timeAxis';
import { AssumptionTag, Card, PageHeader, SourceNote } from '../components/ui';
import type { Column } from '../lib/export';

const axis = { fontSize: 12, fill: '#404040' };

export function MarketShare() {
  const { rows, chartTotals, selMonths, basis, brand, reported, status } = useData();
  const cur = useMemo(() => monthRows(rows, basis, chartTotals, selMonths, reported), [rows, basis, chartTotals, selMonths, reported]);
  const tab = useMemo(() => monthRows(rows, 'tables', chartTotals, selMonths, reported), [rows, chartTotals, selMonths, reported]);
  const cha = useMemo(() => monthRows(rows, 'charts', chartTotals, selMonths, reported), [rows, chartTotals, selMonths, reported]);

  const focus: Brand | 'market' = brand === 'all' ? 'market' : brand;
  const pick = (r: (typeof cur)[number]) => (focus === 'market' ? r.total : r[focus]);
  const rangeData = cur.map((r, i) => {
    const range = sourceRange(pick(tab[i]), pick(cha[i]));
    const st = status(r.month, 'charts');
    return {
      month: r.month, label: fmtMonthShort(r.month), value: pick(r), tables: pick(tab[i]), charts: pick(cha[i]),
      range: range && range[0] !== range[1] ? range : null, low: range?.[0] ?? null, high: range?.[1] ?? null,
      note: statusText(st === 'gap' ? 'gap' : st) ?? '',
    };
  });
  const focusLabel = focus === 'market' ? 'Total market' : focus;

  type MomRow = { series: string } & Record<string, string | number | null>;
  const momRows: MomRow[] = [...BRANDS, 'Market' as const].map((b) => {
    const row: MomRow = { series: b };
    cur.forEach((r, i) => {
      const v = b === 'Market' ? r.total : r[b];
      row[`v_${r.month}`] = v;
      const prev = i === 0 ? null : cur[i - 1];
      row[`c_${r.month}`] = prev ? pctChange(b === 'Market' ? prev.total : prev[b], v) : null;
    });
    return row;
  });

  const rangeCols: Column<(typeof rangeData)[number]>[] = [
    { key: 'month', label: 'Month', format: (v) => fmtMonth(String(v)) },
    { key: 'value', label: `${BASIS_LABEL[basis]} (point)`, align: 'right', format: (v) => fmtP(v as number | null, 2) },
    { key: 'tables', label: 'Tables', align: 'right', format: (v) => fmtP(v as number | null, 2) },
    { key: 'charts', label: 'Charts', align: 'right', format: (v) => fmtP(v as number | null, 2) },
    { key: 'low', label: 'Range low', align: 'right', format: (v) => fmtP(v as number | null, 2) },
    { key: 'high', label: 'Range high', align: 'right', format: (v) => fmtP(v as number | null, 2) },
    { key: 'note', label: 'Note' },
  ];

  const cellNote = (m: string, i: number) => {
    const st = status(m);
    if (st !== 'reported') return statusText(st);
    if (i === 0) return '–';
    const prevSt = status(cur[i - 1].month);
    if (prevSt === 'gap') return 'after gap';
    if (prevSt === 'invalid') return 'after invalid month';
    return null;
  };

  return (
    <>
      <PageHeader
        eyebrow="Market share"
        title="Share of print, paid spend by month"
        intro={<p>Share of rate-card spend in paid print press across Orange, Mascom and BTC. Switch the basis at the top to see how much the answer depends on which report figure you trust. February and March 2026 have no report and are left blank.</p>}
      />
      <div className="grid gap-6 xl:grid-cols-2">
        <ShareStack annotations={[{ month: '2026-07', label: 'Orange exits print' }, { month: '2026-10', label: 'Mascom rebrand' }]} />

        <ChartCard
          title={`${focusLabel}: monthly spend with source range`}
          subtitle={<>Dot = {BASIS_LABEL[basis]} basis. Grey bar = range from the tables total to the charts total. Use the brand focus filter to switch series.</>}
          ariaSummary={`Point and range chart for ${focusLabel}. ${rangeData.map((d) => d.value === null ? `${fmtMonth(d.month)}: ${d.note || 'no figure'}` : `${fmtMonth(d.month)}: ${fmtP(d.value)}, range ${fmtP(d.low)} to ${fmtP(d.high)}`).join('. ')}.`}
          data={rangeData}
          columns={rangeCols}
          footnote="A wide bar means the two report sources disagree. May 2026 has no range because its charts are invalid. The Adjusted dot can sit below the range because it removes duplicates that both report figures contain."
        >
          <ResponsiveContainer width="100%" height={320}>
            <ComposedChart data={rangeData} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
              <HatchDefs />
              <CartesianGrid vertical={false} stroke="#EAEAEA" />
              <XAxis dataKey="label" axisLine={false} tickLine={false} {...monthAxisProps(rangeData.length)} />
              <YAxis tickFormatter={fmtPk} tick={axis} axisLine={false} tickLine={false} width={56} domain={[0, 'auto']} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {statusAreas(selMonths, (m) => status(m, 'charts'))}
              <Bar dataKey="range" name="Tables to charts range" fill={RANGE_GREY} barSize={14} radius={2} isAnimationActive={false} />
              <Scatter dataKey="value" name={`${BASIS_LABEL[basis]} basis`} fill={focus === 'Orange' ? ORANGE : INK} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <Card className="mt-6">
        <h2 className="text-base font-semibold text-ink">Month-on-month change</h2>
        <p className="mt-1 text-sm text-neutral-600">{BASIS_LABEL[basis]} basis. A change is only shown between two consecutive reported months; changes from a zero base are n/a.</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-sm">
            <caption className="sr-only">Month-on-month change by brand, {BASIS_LABEL[basis]} basis</caption>
            <thead>
              <tr className="border-b border-neutral-200 text-left text-neutral-700">
                <th scope="col" className="sticky left-0 bg-white py-2 pr-4 font-semibold">Series</th>
                {cur.map((r) => <th key={r.month} scope="col" className="whitespace-nowrap px-2 py-2 text-right font-semibold">{fmtMonthShort(r.month)}</th>)}
              </tr>
            </thead>
            <tbody>
              {momRows.map((r) => (
                <tr key={r.series} className="border-b border-neutral-100">
                  <th scope="row" className="sticky left-0 bg-white py-2 pr-4 text-left font-medium">
                    <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: r.series === 'Market' ? '#fff' : BRAND_COLOR[r.series as Brand], border: r.series === 'Market' ? '1px solid #111' : undefined }} aria-hidden="true" />
                    {r.series}
                  </th>
                  {cur.map((m, i) => {
                    const c = r[`c_${m.month}`] as number | null;
                    const note = cellNote(m.month, i);
                    const gap = status(m.month) !== 'reported';
                    return (
                      <td key={m.month} className={`px-2 py-2 text-right tabular ${gap ? 'bg-neutral-50' : ''}`}>
                        <span className={`block ${gap ? 'text-xs text-neutral-600' : 'font-medium text-ink'}`}>{c !== null ? fmtPctSigned(c) : note ?? 'n/a'}</span>
                        {!gap && <span className="block text-xs text-neutral-600">{fmtP(r[`v_${m.month}`] as number | null)}</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <AssumptionTag>Treat any change below 25%, or one where tables and charts disagree on direction, as noise until confirmed. No figures are interpolated for February and March 2026.</AssumptionTag>
        <SourceNote />
      </Card>
    </>
  );
}
