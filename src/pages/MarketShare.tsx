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
import { AssumptionTag, Card, PageHeader, SourceNote } from '../components/ui';
import type { Column } from '../lib/export';

const axis = { fontSize: 12, fill: '#404040' };

export function MarketShare() {
  const { rows, chartTotals, selMonths, basis, brand } = useData();
  const cur = useMemo(() => monthRows(rows, basis, chartTotals, selMonths), [rows, basis, chartTotals, selMonths]);
  const tab = useMemo(() => monthRows(rows, 'tables', chartTotals, selMonths), [rows, chartTotals, selMonths]);
  const cha = useMemo(() => monthRows(rows, 'charts', chartTotals, selMonths), [rows, chartTotals, selMonths]);

  const focus: Brand | 'market' = brand === 'all' ? 'market' : brand;
  const pick = (r: (typeof cur)[number]) => (focus === 'market' ? r.total : r[focus]);
  const rangeData = cur.map((r, i) => {
    const range = sourceRange(pick(tab[i]), pick(cha[i]));
    return { month: r.month, label: fmtMonthShort(r.month), value: pick(r), tables: pick(tab[i]), charts: pick(cha[i]), range, low: range?.[0] ?? null, high: range?.[1] ?? null };
  });
  const focusLabel = focus === 'market' ? 'Total market' : focus;

  type MomRow = { series: string } & Record<string, string | number | null>;
  const momRows: MomRow[] = [...BRANDS, 'Market' as const].map((b) => {
    const row: MomRow = { series: b };
    cur.forEach((r, i) => {
      const v = b === 'Market' ? r.total : r[b];
      row[`v_${r.month}`] = v;
      row[`c_${r.month}`] = i === 0 ? null : pctChange(b === 'Market' ? cur[i - 1].total : cur[i - 1][b], v);
    });
    return row;
  });

  const rangeCols: Column<(typeof rangeData)[number]>[] = [
    { key: 'month', label: 'Month', format: (v) => fmtMonth(String(v)) },
    { key: 'value', label: `${BASIS_LABEL[basis]} (point)`, align: 'right', format: (v) => fmtP(v as number, 2) },
    { key: 'tables', label: 'Tables', align: 'right', format: (v) => fmtP(v as number, 2) },
    { key: 'charts', label: 'Charts', align: 'right', format: (v) => fmtP(v as number, 2) },
    { key: 'low', label: 'Range low', align: 'right', format: (v) => fmtP(v as number, 2) },
    { key: 'high', label: 'Range high', align: 'right', format: (v) => fmtP(v as number, 2) },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Market share"
        title="Share of print, paid spend by month"
        intro={<p>Share of rate-card spend in paid print press across Orange, Mascom and BTC. Switch the basis at the top to see how much the answer depends on which report figure you trust.</p>}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <ShareStack />

        <ChartCard
          title={`${focusLabel}: monthly spend with source range`}
          subtitle={<>Dot = {BASIS_LABEL[basis]} basis. Grey bar = range from the tables total to the charts total. Use the brand focus filter to switch series.</>}
          ariaSummary={`Point and range chart for ${focusLabel}. ${rangeData.map((d) => `${fmtMonth(d.month)}: ${fmtP(d.value)}, range ${fmtP(d.low)} to ${fmtP(d.high)}`).join('. ')}.`}
          data={rangeData}
          columns={rangeCols}
          footnote="A wide bar means the two report sources disagree. The Adjusted dot can sit below the range because it removes duplicates that both report figures contain."
        >
          <ResponsiveContainer width="100%" height={320}>
            <ComposedChart data={rangeData} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#EAEAEA" />
              <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={fmtPk} tick={axis} axisLine={false} tickLine={false} width={56} domain={[0, 'auto']} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="range" name="Tables to charts range" fill={RANGE_GREY} barSize={18} radius={2} isAnimationActive={false} />
              <Scatter dataKey="value" name={`${BASIS_LABEL[basis]} basis`} fill={focus === 'Orange' ? ORANGE : INK} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <Card className="mt-6">
        <h2 className="text-base font-semibold text-ink">Month-on-month change</h2>
        <p className="mt-1 text-sm text-neutral-600">{BASIS_LABEL[basis]} basis. Percentages from a zero base are shown as n/a.</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <caption className="sr-only">Month-on-month change by brand, {BASIS_LABEL[basis]} basis</caption>
            <thead>
              <tr className="border-b border-neutral-200 text-left text-neutral-700">
                <th scope="col" className="py-2 pr-4 font-semibold">Series</th>
                {cur.map((r) => <th key={r.month} scope="col" className="px-3 py-2 text-right font-semibold">{fmtMonth(r.month)}</th>)}
              </tr>
            </thead>
            <tbody>
              {momRows.map((r) => (
                <tr key={r.series} className="border-b border-neutral-100">
                  <th scope="row" className="py-2 pr-4 text-left font-medium">
                    <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: r.series === 'Market' ? '#fff' : BRAND_COLOR[r.series as Brand], border: r.series === 'Market' ? '1px solid #111' : undefined }} aria-hidden="true" />
                    {r.series}
                  </th>
                  {cur.map((m) => {
                    const c = r[`c_${m.month}`] as number | null;
                    return (
                      <td key={m.month} className="px-3 py-2 text-right tabular">
                        <span className="block font-medium text-ink">{c === null ? (m.month === cur[0].month ? '–' : 'n/a') : fmtPctSigned(c)}</span>
                        <span className="block text-xs text-neutral-600">{fmtP(r[`v_${m.month}`] as number | null)}</span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <AssumptionTag>Treat any change below 25%, or one where tables and charts disagree on direction, as noise until confirmed.</AssumptionTag>
        <SourceNote />
      </Card>
    </>
  );
}
