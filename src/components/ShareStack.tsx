import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useData } from '../state/DataContext';
import { monthRows } from '../data/insights';
import type { Brand } from '../data/types';
import { BRAND_COLOR } from '../lib/colors';
import { fmtMonth, fmtMonthShort, fmtP, fmtPct } from '../lib/format';
import type { Column } from '../lib/export';
import { ChartCard } from './ChartCard';
import { ChartTooltip } from './ChartTooltip';

const axis = { fontSize: 12, fill: '#404040' };

export function ShareStack({ title = 'Share of print, paid spend', height = 320 }: { title?: string; height?: number }) {
  const { rows, chartTotals, selMonths, basis } = useData();
  const data = monthRows(rows, basis, chartTotals, selMonths).map((r) => {
    const t = r.total ?? 0;
    const s = (b: Brand) => (t && r[b] !== null ? (r[b] as number) / t : 0);
    return { month: r.month, label: fmtMonthShort(r.month), Orange: s('Orange'), Mascom: s('Mascom'), BTC: s('BTC'), total: r.total };
  });
  const cols: Column<(typeof data)[number]>[] = [
    { key: 'month', label: 'Month', format: (v) => fmtMonth(String(v)) },
    { key: 'Orange', label: 'Orange share', align: 'right', format: (v) => fmtPct(v as number) },
    { key: 'Mascom', label: 'Mascom share', align: 'right', format: (v) => fmtPct(v as number) },
    { key: 'BTC', label: 'BTC share', align: 'right', format: (v) => fmtPct(v as number) },
    { key: 'total', label: 'Market total', align: 'right', format: (v) => fmtP(v as number, 2) },
  ];
  const last = data[data.length - 1];
  return (
    <ChartCard
      title={title}
      subtitle="100% stacked by month"
      ariaSummary={`100% stacked column chart. ${data.map((d) => `${fmtMonth(d.month)}: Mascom ${fmtPct(d.Mascom)}, BTC ${fmtPct(d.BTC)}, Orange ${fmtPct(d.Orange)}`).join('. ')}.`}
      data={data}
      columns={cols}
      footnote={last ? <>In {fmtMonth(last.month)}, Mascom holds {fmtPct(last.Mascom)}, BTC {fmtPct(last.BTC)} and Orange {fmtPct(last.Orange)}.</> : null}
    >
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#EAEAEA" />
          <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={(v) => `${Math.round(v * 100)}%`} domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} tick={axis} axisLine={false} tickLine={false} width={44} />
          <Tooltip content={<ChartTooltip percent />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="Orange" stackId="s" fill={BRAND_COLOR.Orange} isAnimationActive={false} />
          <Bar dataKey="Mascom" stackId="s" fill={BRAND_COLOR.Mascom} isAnimationActive={false} />
          <Bar dataKey="BTC" stackId="s" fill={BRAND_COLOR.BTC} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
