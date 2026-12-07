import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ReferenceArea, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts';
import type { BasisRow } from '../data/bases';
import { groupSum, isBrand } from '../data/bases';
import { BRANDS, type Brand } from '../data/types';
import { useData } from '../state/DataContext';
import { hrefFor } from '../state/url';
import { ADS, creativesByPlacement, matchAds } from '../data/ads';
import { BRAND_COLOR } from '../lib/colors';
import { fmtDate, fmtMonth, fmtMonthShort, fmtP, fmtPk } from '../lib/format';
import { HatchDefs, statusAreas, monthAxisProps } from './timeAxis';
import { NO_REPORT } from '../data/types';
import type { Column } from '../lib/export';
import { ChartCard } from './ChartCard';
import { ChartTooltip } from './ChartTooltip';
import { DataTable } from './DataTable';

const axis = { fontSize: 12, fill: '#404040' };

export function useBreakdownNote() {
  const { basis } = useData();
  return basis === 'charts' ? 'Breakdown uses table rows: chart totals have no row detail' : undefined;
}

function brandsInScope(rows: BasisRow[], focus: Brand | 'all'): Brand[] {
  const present = BRANDS.filter((b) => rows.some((r) => r.brand === b));
  return focus === 'all' ? present : present.filter((b) => b === focus);
}

/** Horizontal grouped bars: one category per row, one bar per brand. */
export function BrandSplitBar({
  title, subtitle, rows, dimension, dimensionLabel, filter, withMonthPicker = true, footnote, sourceMonths, limit, forceCategories,
}: {
  sourceMonths?: string[];
  limit?: number;
  /** Categories to show even at zero, e.g. a publication a brand never used. */
  forceCategories?: string[];
  title: string;
  subtitle?: React.ReactNode;
  rows: BasisRow[];
  dimension: 'product_group' | 'publication' | 'product_clean';
  dimensionLabel: string;
  filter?: (r: BasisRow) => boolean;
  withMonthPicker?: boolean;
  footnote?: React.ReactNode;
}) {
  const { selMonths, selReported, brand } = useData();
  const [month, setMonth] = useState<string>('all');
  const note = useBreakdownNote();
  const activeMonth = month !== 'all' && selMonths.includes(month) ? month : 'all';
  const scoped = rows.filter((r) => (activeMonth === 'all' || r.month === activeMonth) && (!filter || filter(r)));
  const brands = brandsInScope(scoped, brand);
  const keys = [...new Set([...scoped.map((r) => r[dimension]), ...(forceCategories ?? [])])];
  const data = keys
    .map((k) => {
      const o: Record<string, string | number> = { name: k };
      let total = 0;
      for (const b of brands) {
        const v = scoped.filter((r) => r.brand === b && r[dimension] === k).reduce((s, r) => s + r.cost, 0);
        o[b] = Math.round(v * 100) / 100;
        total += v;
      }
      o.total = Math.round(total * 100) / 100;
      return o;
    })
    .filter((o) => (o.total as number) > 0 || forceCategories?.includes(o.name as string))
    .sort((a, b) => (b.total as number) - (a.total as number))
    .slice(0, limit ?? Infinity);

  type Row = (typeof data)[number];
  const columns: Column<Row>[] = [
    { key: 'name', label: dimensionLabel },
    ...brands.map((b) => ({ key: b, label: b, align: 'right' as const, format: (v: unknown) => fmtP(v as number, 2) })),
    { key: 'total', label: 'Total', align: 'right', format: (v) => fmtP(v as number, 2) },
  ];
  const months = activeMonth === 'all' ? sourceMonths ?? selMonths : [activeMonth];

  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      ariaSummary={`Horizontal bar chart of spend by ${dimensionLabel.toLowerCase()} and brand. ${data.slice(0, 6).map((d) => `${d.name}: ${brands.map((b) => `${b} ${fmtP(d[b] as number)}`).join(', ')}`).join('. ')}.`}
      data={data}
      columns={columns}
      source={{ months, note }}
      footnote={footnote}
      actions={withMonthPicker ? (
        <label className="text-xs text-neutral-700">
          <span className="sr-only">Month for {title}</span>
          <select className="rounded-md border border-neutral-300 px-2 py-1 text-xs" value={activeMonth} onChange={(e) => setMonth(e.target.value)}>
            <option value="all">All selected months</option>
            {selReported.filter((m) => !sourceMonths || sourceMonths.includes(m)).map((m) => <option key={m} value={m}>{fmtMonth(m)}</option>)}
          </select>
        </label>
      ) : undefined}
    >
      {data.length ? (
        <ResponsiveContainer width="100%" height={Math.max(180, data.length * (brands.length > 1 ? 40 : 28) + 60)}>
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }} barCategoryGap={6}>
            <CartesianGrid horizontal={false} stroke="#EAEAEA" />
            <XAxis type="number" tickFormatter={fmtPk} tick={axis} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="name" width={170} tick={axis} axisLine={false} tickLine={false} interval={0} />
            <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
            {brands.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
            {brands.map((b) => <Bar key={b} dataKey={b} fill={BRAND_COLOR[b]} isAnimationActive={false} radius={[0, 2, 2, 0]} />)}
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <p className="py-10 text-center text-sm text-neutral-600">No placements in this selection.</p>
      )}
    </ChartCard>
  );
}

/** Stacked spend by product group per month for one brand. */
export function GroupByMonth({ rows, brand }: { rows: BasisRow[]; brand: Brand }) {
  const { selMonths, reported, status } = useData();
  const note = useBreakdownNote();
  const r = rows.filter((x) => x.brand === brand);
  const groups = [...groupSum(r, (x) => x.product_group).entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g);
  const data = selMonths.map((m) => {
    const o: Record<string, string | number | null> = { month: m, label: fmtMonthShort(m) };
    for (const g of groups) o[g] = reported.has(m) ? Math.round(r.filter((x) => x.month === m && x.product_group === g).reduce((s, x) => s + x.cost, 0) * 100) / 100 : null;
    o.note = reported.has(m) ? '' : NO_REPORT;
    return o;
  });
  // Greys for competitors; Orange gets the accent ramp only for its own data.
  const ramp = brand === 'Orange' ? ['#FF7900', '#B35500', '#FFB066', '#7A3A00', '#FFD3A8', '#E06A00', '#5C2B00', '#FFC285'] : ['#1F1F1F', '#555555', '#8A8A8A', '#B5B5B5', '#D9D9D9', '#3D3D3D', '#707070', '#A0A0A0'];
  const columns: Column<(typeof data)[number]>[] = [
    { key: 'month', label: 'Month', format: (v) => fmtMonth(String(v)) },
    ...groups.map((g) => ({ key: g, label: g, align: 'right' as const, format: (v: unknown) => fmtP(v as number | null, 2) })),
    { key: 'note', label: 'Note' },
  ];
  return (
    <ChartCard
      title={`${brand}: spend by product group and month`}
      subtitle="Stacked columns. Hover a segment for the exact value."
      ariaSummary={`Stacked column chart of ${brand} spend by product group for ${selMonths.map((m) => fmtMonth(m)).join(', ')}.`}
      data={data}
      columns={columns}
      source={{ note }}
      footnote={<span className="text-neutral-600">Product groups are analyst groupings.</span>}
    >
      {groups.length ? (
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
            <HatchDefs />
            <CartesianGrid vertical={false} stroke="#EAEAEA" />
            <XAxis dataKey="label" axisLine={false} tickLine={false} {...monthAxisProps(data.length)} />
            <YAxis tickFormatter={fmtPk} tick={axis} axisLine={false} tickLine={false} width={56} />
            <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(0,0,0,0.04)' }} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            {statusAreas(selMonths, (m) => status(m, 'adjusted'))}
            {groups.map((g, i) => <Bar key={g} dataKey={g} stackId="s" fill={ramp[i % ramp.length]} stroke="#fff" strokeWidth={1} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
      ) : (
        <p className="py-10 text-center text-sm text-neutral-600">{brand} has no placements on this basis in the selected months.</p>
      )}
    </ChartCard>
  );
}

/** Campaign timeline: one row per product, one dot per placement. */
export function CampaignTimeline({ rows, title = 'Campaign timeline', filter, subtitle }: { rows: BasisRow[]; title?: string; filter?: (r: BasisRow) => boolean; subtitle?: React.ReactNode }) {
  const { brand, selMonths, reported } = useData();
  const note = useBreakdownNote();
  const [group, setGroup] = useState('all');
  const groupsAvail = [...new Set(rows.filter((r) => !filter || filter(r)).map((r) => r.product_group))].sort();
  const scoped = rows.filter((r) => r.date && isBrand(r.brand) && (brand === 'all' || r.brand === brand) && (!filter || filter(r)) && (group === 'all' || r.product_group === group));
  const products = useMemo(() => {
    const first = new Map<string, string>();
    for (const r of scoped) {
      const k = `${r.product_clean} (${r.brand})`;
      if (!first.has(k) || (r.date as string) < (first.get(k) as string)) first.set(k, r.date as string);
    }
    return [...first.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([k]) => k);
  }, [scoped]);
  const points = scoped.map((r) => ({
    x: Date.parse(r.date as string),
    y: products.indexOf(`${r.product_clean} (${r.brand})`),
    z: r.cost,
    brand: r.brand,
    product: r.product_clean,
    publication: r.publication,
    date: r.date,
    cost: r.cost,
  }));
  const brands = brandsInScope(scoped, brand);
  const columns: Column<(typeof points)[number]>[] = [
    { key: 'date', label: 'Date', format: (v) => fmtDate(v as string) },
    { key: 'brand', label: 'Brand' },
    { key: 'product', label: 'Campaign (product)' },
    { key: 'publication', label: 'Publication' },
    { key: 'cost', label: 'Rate card', align: 'right', format: (v) => fmtP(v as number, 2) },
  ];
  const xs = points.map((p) => p.x);
  const gaps = selMonths.filter((m) => !reported.has(m)).map((m) => {
    const [y, mo] = m.split('-').map(Number);
    return { m, x1: Date.UTC(y, mo - 1, 1), x2: Date.UTC(y, mo, 1) - 1 };
  });
  const xMin = Math.min(...xs, ...gaps.map((g) => g.x1)) - 86400000 * 2;
  const xMax = Math.max(...xs, ...gaps.map((g) => g.x2)) + 86400000 * 2;
  const monthTicks: number[] = [];
  if (Number.isFinite(xMin) && Number.isFinite(xMax)) {
    const d0 = new Date(xMin);
    for (let y = d0.getUTCFullYear(), mo = d0.getUTCMonth() + 1; ; mo++) {
      if (mo > 11) { mo = 0; y++; }
      const t = Date.UTC(y, mo, 1);
      if (t > xMax) break;
      monthTicks.push(t);
    }
  }
  return (
    <ChartCard
      title={title}
      actions={groupsAvail.length > 1 ? (
        <label className="text-xs text-neutral-700">
          <span className="sr-only">Product group for {title}</span>
          <select className="rounded-md border border-neutral-300 px-2 py-1 text-xs" value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="all">All groups</option>
            {groupsAvail.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </label>
      ) : undefined}
      subtitle={subtitle ?? 'Each dot is one placement, sized by rate-card value. Rows are ordered by first appearance.'}
      ariaSummary={`Timeline of ${products.length} campaigns and ${points.length} placements.`}
      data={[...points].sort((a, b) => a.x - b.x)}
      columns={columns}
      source={{ note: note ? `${note}; dates use the report month where date_raw has a typo` : 'dates use the report month where date_raw has a typo' }}
    >
      {points.length ? (
        <ResponsiveContainer width="100%" height={products.length * 20 + 80}>
          <ScatterChart margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
            <HatchDefs />
            <CartesianGrid stroke="#F0F0F0" />
            {gaps.map((g) => <ReferenceArea key={g.m} x1={g.x1} x2={g.x2} fill="url(#obmi-hatch)" fillOpacity={1} ifOverflow="extendDomain" label={{ value: NO_REPORT, position: 'insideTop', fill: '#444', fontSize: 10, angle: -90, dy: 60 }} />)}
            <XAxis type="number" dataKey="x" domain={[xMin, xMax]} ticks={monthTicks} tickFormatter={(v) => fmtMonthShort(new Date(v).toISOString().slice(0, 7))} tick={{ ...axis, fontSize: 11 }} scale="time" interval={0} />
            <YAxis type="number" dataKey="y" domain={[-0.5, products.length - 0.5]} ticks={products.map((_, i) => i)} tickFormatter={(i) => products[i] ?? ''} width={230} tick={{ ...axis, fontSize: 10 }} reversed interval={0} />
            <ZAxis type="number" dataKey="z" range={[30, 220]} />
            <Tooltip
              cursor={false}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as (typeof points)[number];
                return (
                  <div className="rounded-md border border-neutral-200 bg-white px-3 py-2 text-xs shadow-sm">
                    <p className="font-semibold text-ink">{p.product}</p>
                    <p className="text-neutral-700">{p.brand} · {p.publication}</p>
                    <p className="text-neutral-700">{fmtDate(p.date)} · <span className="font-medium text-ink tabular">{fmtP(p.cost, 2)}</span></p>
                  </div>
                );
              }}
            />
            {brands.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
            {brands.map((b) => <Scatter key={b} name={b} data={points.filter((p) => p.brand === b)} fill={BRAND_COLOR[b]} fillOpacity={0.85} isAnimationActive={false} />)}
          </ScatterChart>
        </ResponsiveContainer>
      ) : (
        <p className="py-10 text-center text-sm text-neutral-600">No dated placements in this selection.</p>
      )}
    </ChartCard>
  );
}

/** Sortable, searchable placements table with filters. */
export function PlacementsTable({ rows }: { rows: BasisRow[] }) {
  const { selReported, brand: focus, rawRows, url } = useData();
  const adFor = useMemo(() => creativesByPlacement(matchAds(ADS, rawRows)), [rawRows]);
  const [month, setMonth] = useState('all');
  const [brand, setBrand] = useState<string>('all');
  const [group, setGroup] = useState('all');
  const [pub, setPub] = useState('all');
  const effBrand = focus !== 'all' ? focus : brand;
  const groups = [...new Set(rows.map((r) => r.product_group))].sort();
  const pubs = [...new Set(rows.map((r) => r.publication))].sort();
  const shown = rows.filter((r) => (month === 'all' || r.month === month) && (effBrand === 'all' || r.brand === effBrand) && (group === 'all' || r.product_group === group) && (pub === 'all' || r.publication === pub));
  const total = shown.reduce((s, r) => s + r.cost, 0);
  const sel = 'rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm';
  const columns: Column<BasisRow>[] = [
    { key: 'date', label: 'Date', format: (v, r) => (v ? fmtDate(v as string) : r.date_raw) },
    { key: 'brand', label: 'Brand' },
    { key: 'product_clean', label: 'Product' },
    { key: 'product_group', label: 'Group' },
    { key: 'publication', label: 'Publication' },
    { key: 'size', label: 'Size' },
    { key: 'cost', label: 'Rate card', align: 'right', format: (v) => fmtP(v as number, 2) },
    { key: 'quality_flag', label: 'Flag', format: (v) => (v ? String(v).replace(/_/g, ' ') : '') },
    { key: 'source', label: 'Source' },
    {
      key: 'id', label: 'Ad', format: (_v, r) => (adFor.has(r.id) ? 'View' : ''),
      render: (r) => {
        const ids = adFor.get(r.id);
        return ids ? <a className="font-medium text-orange-dark underline" href={hrefFor(url, { page: 'ads', tab: ids[0] })} aria-label={`View ad for ${r.product_clean}, ${r.publication}, ${r.date_raw}`}>View</a> : '';
      },
    },
  ];
  return (
    <div className="rounded-lg border border-neutral-200 p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-ink">Placements</h2>
          <p className="mt-1 text-sm text-neutral-600">Every placement on the current basis. Click a column to sort.</p>
        </div>
        <p className="text-sm text-neutral-800 tabular" aria-live="polite">{shown.length} placements · {fmtP(total, 2)}</p>
      </div>
      <div className="mb-3 flex flex-wrap gap-3" role="group" aria-label="Placement filters">
        <label className="flex flex-col gap-1 text-xs font-medium text-neutral-700">Month
          <select className={sel} value={month} onChange={(e) => setMonth(e.target.value)}>
            <option value="all">All selected</option>
            {selReported.map((m) => <option key={m} value={m}>{fmtMonth(m)}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-neutral-700">Brand
          <select className={sel} value={effBrand} onChange={(e) => setBrand(e.target.value)} disabled={focus !== 'all'}>
            <option value="all">All</option>
            {BRANDS.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-neutral-700">Group
          <select className={sel} value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="all">All</option>
            {groups.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-neutral-700">Publication
          <select className={sel} value={pub} onChange={(e) => setPub(e.target.value)}>
            <option value="all">All</option>
            {pubs.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
      </div>
      <DataTable rows={shown} columns={columns} caption="Placements" searchable maxHeight={520} rowKey={(r) => r.id} initialSort={{ key: 'date', dir: 'asc' }} />
    </div>
  );
}
