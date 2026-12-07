import { Bar, BarChart, CartesianGrid, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useData } from '../state/DataContext';
import { monthRows } from '../data/insights';
import type { Brand } from '../data/types';
import { BRAND_COLOR } from '../lib/colors';
import { fmtMonth, fmtMonthShort, fmtP, fmtPct } from '../lib/format';
import type { Column } from '../lib/export';
import { ChartCard } from './ChartCard';
import { ChartTooltip } from './ChartTooltip';
import { annotationPosition, HatchDefs, statusAreas, statusText, monthAxisProps } from './timeAxis';

const axis = { fontSize: 12, fill: '#404040' };

export interface Annotation { month: string; label: string }

export function ShareStack({ title = 'Share of print, paid spend', height = 320, annotations = [] }: { title?: string; height?: number; annotations?: Annotation[] }) {
  const { rows, chartTotals, selMonths, basis, reported, status } = useData();
  const data = monthRows(rows, basis, chartTotals, selMonths, reported).map((r) => {
    const t = r.total;
    const s = (b: Brand) => (t && r[b] !== null ? (r[b] as number) / t : t === 0 ? 0 : null);
    return { month: r.month, label: fmtMonthShort(r.month), Orange: s('Orange'), Mascom: s('Mascom'), BTC: s('BTC'), total: r.total, note: statusText(status(r.month)) ?? '' };
  });
  const cols: Column<(typeof data)[number]>[] = [
    { key: 'month', label: 'Month', format: (v) => fmtMonth(String(v)) },
    { key: 'Orange', label: 'Orange share', align: 'right', format: (v) => fmtPct(v as number | null) },
    { key: 'Mascom', label: 'Mascom share', align: 'right', format: (v) => fmtPct(v as number | null) },
    { key: 'BTC', label: 'BTC share', align: 'right', format: (v) => fmtPct(v as number | null) },
    { key: 'total', label: 'Market total', align: 'right', format: (v) => fmtP(v as number | null, 2) },
    { key: 'note', label: 'Note' },
  ];
  const withData = data.filter((d) => d.total !== null);
  const last = withData[withData.length - 1];
  const inRange = annotations.filter((a) => selMonths.includes(a.month));
  return (
    <ChartCard
      title={title}
      subtitle="100% stacked by month. Hatched bands mark months with no report."
      ariaSummary={`100% stacked column chart. ${data.map((d) => d.total === null ? `${fmtMonth(d.month)}: ${d.note || 'no data'}` : `${fmtMonth(d.month)}: Mascom ${fmtPct(d.Mascom)}, BTC ${fmtPct(d.BTC)}, Orange ${fmtPct(d.Orange)}`).join('. ')}.`}
      data={data}
      columns={cols}
      footnote={last ? <>In {fmtMonth(last.month)}, Mascom holds {fmtPct(last.Mascom)}, BTC {fmtPct(last.BTC)} and Orange {fmtPct(last.Orange)}.</> : null}
    >
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: inRange.length ? 22 : 8, right: 8, left: 0, bottom: 0 }}>
          <HatchDefs />
          <CartesianGrid vertical={false} stroke="#EAEAEA" />
          <XAxis dataKey="label" axisLine={false} tickLine={false} {...monthAxisProps(data.length)} />
          <YAxis tickFormatter={(v) => `${Math.round(v * 100)}%`} domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} tick={axis} axisLine={false} tickLine={false} width={44} />
          <Tooltip content={<ChartTooltip percent />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          {statusAreas(selMonths, (m) => status(m))}
          <Bar dataKey="Orange" stackId="s" fill={BRAND_COLOR.Orange} isAnimationActive={false} />
          <Bar dataKey="Mascom" stackId="s" fill={BRAND_COLOR.Mascom} isAnimationActive={false} />
          <Bar dataKey="BTC" stackId="s" fill={BRAND_COLOR.BTC} isAnimationActive={false} />
          {inRange.map((a) => (
            <ReferenceLine key={a.month} x={fmtMonthShort(a.month)} stroke="#111" strokeDasharray="2 3" ifOverflow="extendDomain" label={{ value: a.label, position: annotationPosition(a.month, selMonths), fill: '#111', fontSize: 11, fontWeight: 600 }} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
