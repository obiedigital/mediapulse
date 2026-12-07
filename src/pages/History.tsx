import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useData } from '../state/DataContext';
import { monthRows } from '../data/insights';
import { BASIS_LABEL, BRANDS, NO_REPORT, type Brand } from '../data/types';
import { basisRows, groupSum } from '../data/bases';
import { BRAND_COLOR } from '../lib/colors';
import { fmtMonth, fmtMonthRange, fmtMonthShort, fmtP, fmtPct, fmtPk } from '../lib/format';
import type { Column } from '../lib/export';
import { ChartCard } from '../components/ChartCard';
import { ChartTooltip } from '../components/ChartTooltip';
import { ShareStack } from '../components/ShareStack';
import { OverlapHeatmap } from '../components/OverlapHeatmap';
import { annotationPosition, HatchDefs, statusAreas, statusText, monthAxisProps } from '../components/timeAxis';
import { AssumptionTag, Card, PageHeader, SectionTitle, SourceNote } from '../components/ui';

const axis = { fontSize: 12, fill: '#404040' };
const ANNOTATIONS = [{ month: '2026-07', label: 'Orange exits print' }, { month: '2026-10', label: 'Mascom rebrand' }];
const TINT: Record<Brand, string> = { Orange: '#FFC799', Mascom: '#9C9C9C', BTC: '#CFCFCF' };

export function History() {
  const { rows, chartTotals, selMonths, months, reported, basis, status, scopedRows, brand } = useData();
  const data = useMemo(() => monthRows(rows, basis, chartTotals, selMonths, reported).map((r) => ({ ...r, label: fmtMonthShort(r.month), note: statusText(status(r.month)) ?? '' })), [rows, basis, chartTotals, selMonths, reported, status]);
  const shown = brand === 'all' ? BRANDS : [brand];

  // Before / after comparison over the full dataset (independent of the month filter).
  const before = months.filter((m) => m <= '2026-06' && reported.has(m));
  const after = months.filter((m) => m >= '2026-07' && reported.has(m));
  const all = useMemo(() => monthRows(rows, basis, chartTotals, months, reported), [rows, basis, chartTotals, months, reported]);
  const br = useMemo(() => basisRows(rows, basis), [rows, basis]);
  const period = (ms: string[]) => {
    const mr = all.filter((r) => ms.includes(r.month) && r.total !== null);
    const total = mr.reduce((s, r) => s + (r.total ?? 0), 0);
    return Object.fromEntries(BRANDS.map((b) => {
      const vals = mr.map((r) => r[b] ?? 0);
      const shares = mr.map((r) => (r.total ? (r[b] ?? 0) / r.total : 0));
      const sum = vals.reduce((s, v) => s + v, 0);
      const groups = [...groupSum(br.filter((x) => x.brand === b && ms.includes(x.month) && !/^Excluded/.test(x.product_group)), (x) => x.product_group).entries()].sort((a, c) => c[1] - a[1]).slice(0, 3);
      return [b, { avg: mr.length ? sum / mr.length : null, avgShare: shares.length ? shares.reduce((s, v) => s + v, 0) / shares.length : null, periodShare: total ? sum / total : null, groups, n: mr.length }];
    })) as Record<Brand, { avg: number | null; avgShare: number | null; periodShare: number | null; groups: [string, number][]; n: number }>;
  };
  const A = period(before), B = period(after);
  const afterLabel = fmtMonthRange(after);
  const compData = BRANDS.map((b) => ({ brand: b, before: A[b].avg, after: B[b].avg }));

  type R = (typeof data)[number];
  const lineCols: Column<R>[] = [
    { key: 'month', label: 'Month', format: (v) => fmtMonth(String(v)) },
    ...BRANDS.map((b) => ({ key: b, label: b, align: 'right' as const, format: (v: unknown) => fmtP(v as number | null, 2) })),
    { key: 'total', label: 'Market', align: 'right', format: (v) => fmtP(v as number | null, 2) },
    { key: 'note', label: 'Note' },
  ];
  const compCols: Column<(typeof compData)[number]>[] = [
    { key: 'brand', label: 'Brand' },
    { key: 'before', label: 'Avg monthly, Oct 2025 to Jun 2026', align: 'right', format: (v) => fmtP(v as number | null, 2) },
    { key: 'after', label: `Avg monthly, ${afterLabel}`, align: 'right', format: (v) => fmtP(v as number | null, 2) },
  ];

  return (
    <>
      <PageHeader
        eyebrow="11-month view"
        title="Orange left print in July 2026; competitors kept their pace"
        intro={<p>Eleven reported months from October 2025 to October 2026. February and March 2026 have no report and stay blank on every chart. Nothing is interpolated.</p>}
      />
      <div className="grid gap-6 xl:grid-cols-2">
        <ChartCard
          title="Monthly spend by brand"
          subtitle="Lines break where a month has no report."
          ariaSummary={`Line chart of monthly spend. ${data.map((d) => d.total === null ? `${fmtMonth(d.month)}: ${d.note || 'no figure'}` : `${fmtMonth(d.month)}: Orange ${fmtP(d.Orange)}, Mascom ${fmtP(d.Mascom)}, BTC ${fmtP(d.BTC)}`).join('. ')}.`}
          data={data}
          columns={lineCols}
          footnote={basis === 'charts' ? 'May 2026 is blank on the Charts basis because its headline charts are copies of April.' : undefined}
        >
          <ResponsiveContainer width="100%" height={320}>
            <LineChart data={data} margin={{ top: 22, right: 12, left: 8, bottom: 0 }}>
              <HatchDefs />
              <CartesianGrid vertical={false} stroke="#EAEAEA" />
              <XAxis dataKey="label" axisLine={false} tickLine={false} {...monthAxisProps(data.length)} />
              <YAxis tickFormatter={fmtPk} tick={axis} axisLine={false} tickLine={false} width={56} />
              <Tooltip content={<ChartTooltip />} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {statusAreas(selMonths, (m) => status(m))}
              {ANNOTATIONS.filter((a) => selMonths.includes(a.month)).map((a) => (
                <ReferenceLine key={a.month} x={fmtMonthShort(a.month)} stroke="#111" strokeDasharray="2 3" label={{ value: a.label, position: annotationPosition(a.month, selMonths), fill: '#111', fontSize: 11, fontWeight: 600 }} />
              ))}
              {shown.map((b) => (
                <Line key={b} type="linear" dataKey={b} stroke={BRAND_COLOR[b]} strokeWidth={b === 'Orange' ? 3 : 2} dot={{ r: 3, fill: BRAND_COLOR[b] }} connectNulls={false} isAnimationActive={false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
        <ShareStack title="Share of print, paid spend" annotations={ANNOTATIONS} />
      </div>

      <SectionTitle>Before and after Orange&rsquo;s exit</SectionTitle>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <ChartCard
          title="Average monthly spend: before and after"
          subtitle={<>Light bar: Oct 2025 to Jun 2026 ({A.Mascom.n} months). Solid bar: {afterLabel} ({B.Mascom.n} months).</>}
          ariaSummary={`Grouped bar chart. ${compData.map((d) => `${d.brand}: ${fmtP(d.before)} before, ${fmtP(d.after)} after`).join('. ')}.`}
          data={compData}
          columns={compCols}
          source={{ months: [...before, ...after], note: 'averages over reported months with a figure' }}
        >
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={compData} margin={{ top: 8, right: 8, left: 8, bottom: 0 }} barGap={4}>
              <CartesianGrid vertical={false} stroke="#EAEAEA" />
              <XAxis dataKey="brand" tick={axis} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={fmtPk} tick={axis} axisLine={false} tickLine={false} width={56} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
              <Bar dataKey="before" name="Oct 2025 to Jun 2026" isAnimationActive={false}>
                {compData.map((d) => <Cell key={d.brand} fill={TINT[d.brand]} />)}
              </Bar>
              <Bar dataKey="after" name={afterLabel} isAnimationActive={false}>
                {compData.map((d) => <Cell key={d.brand} fill={BRAND_COLOR[d.brand]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <Card>
          <h3 className="text-base font-semibold text-ink">Per brand, before and after</h3>
          <p className="mt-1 text-sm text-neutral-600">{BASIS_LABEL[basis]} basis. Average share is the mean of monthly shares.</p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-sm">
              <caption className="sr-only">Before and after comparison by brand</caption>
              <thead>
                <tr className="border-b border-neutral-200 text-left text-xs text-neutral-600">
                  <th scope="col" className="py-2 pr-3 font-medium">Brand</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Period</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Avg monthly spend</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Avg share</th>
                  <th scope="col" className="py-2 font-medium">Top product groups</th>
                </tr>
              </thead>
              <tbody>
                {BRANDS.map((b) => [['Oct 2025 to Jun 2026', A[b]], [afterLabel, B[b]]].map(([label, p], i) => {
                  const v = p as (typeof A)[Brand];
                  return (
                    <tr key={b + i} className={i === 1 ? 'border-b border-neutral-200' : ''}>
                      {i === 0 && <th scope="row" rowSpan={2} className="py-2 pr-3 text-left align-top font-semibold"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm" style={{ background: BRAND_COLOR[b] }} aria-hidden="true" />{b}</th>}
                      <td className="py-2 pr-3 text-neutral-700">{label as string}</td>
                      <td className="py-2 pr-3 text-right tabular font-medium">{fmtP(v.avg)}</td>
                      <td className="py-2 pr-3 text-right tabular">{fmtPct(v.avgShare)}</td>
                      <td className="py-2 text-neutral-800">{v.groups.length ? v.groups.map(([g, s]) => `${g} (${fmtPk(s)})`).join(', ') : 'None'}</td>
                    </tr>
                  );
                }))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-neutral-800">
            Mascom averaged {fmtP(A.Mascom.avg)} a month before and {fmtP(B.Mascom.avg)} after; its average share moved from {fmtPct(A.Mascom.avgShare)} to {fmtPct(B.Mascom.avgShare)}. The share gain comes mainly from Orange&rsquo;s exit.
          </p>
          <AssumptionTag>Periods are fixed at the July 2026 break and ignore the month filter. Charts basis averages skip May 2026.</AssumptionTag>
          <SourceNote months={[...before, ...after]} />
        </Card>
      </div>

      <SectionTitle>Where Orange was present or absent</SectionTitle>
      <OverlapHeatmap rows={scopedRows} />
      <p className="mt-3 text-xs text-neutral-600">Selected range: {fmtMonthRange(selMonths)}. Months shown as {NO_REPORT.toLowerCase()} are blank by design.</p>
    </>
  );
}
