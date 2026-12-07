import { BRANDS, type Basis, type Brand, type BrandValues, type ChartTotals, type MonthStatus, type MonthlyTotals, type Placement, type RowOptions } from './types';

export const round2 = (n: number) => Math.round(n * 100) / 100;

export type BasisRow = Placement & { brand: string };

export function isBrand(b: string): b is Brand {
  return (BRANDS as readonly string[]).includes(b);
}

/** Apply the global toggles and the user's group overrides to the raw rows. */
export function prepareRows(rows: Placement[], opts: RowOptions): Placement[] {
  return rows
    .filter((r) => (opts.valueAddPaid || r.flag !== 'value_add_ambiguous') && (opts.includeCorporate || !r.is_corporate))
    .map((r) => {
      const g = opts.groupOverrides[r.product_clean];
      return g && g !== r.product_group ? { ...r, product_group: g } : r;
    });
}

function nextMonth(m: string): string {
  const [y, mo] = m.split('-').map(Number);
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
}

/** Months that have a report: any placement row or any chart entry. */
export function reportedMonths(rows: Placement[], chartTotals: ChartTotals): Set<string> {
  return new Set([...rows.map((r) => r.month), ...Object.keys(chartTotals)]);
}

/** Every calendar month from the first to the last reported month, gaps included. */
export function allMonths(rows: Placement[], chartTotals: ChartTotals): string[] {
  const rep = [...reportedMonths(rows, chartTotals)].filter((m) => /^\d{4}-\d{2}$/.test(m)).sort();
  if (!rep.length) return [];
  const out: string[] = [];
  for (let m = rep[0]; m <= rep[rep.length - 1]; m = nextMonth(m)) out.push(m);
  return out;
}

export function monthStatus(m: string, basis: Basis, reported: Set<string>, chartTotals: ChartTotals): MonthStatus {
  if (!reported.has(m)) return 'gap';
  if (basis === 'charts') {
    const c = chartTotals[m];
    if (c && BRANDS.some((b) => c[b] === null)) return 'invalid';
  }
  return 'reported';
}

/**
 * Rows that make up a basis, each tagged with the brand that basis assigns.
 * Charts have no row detail, so breakdowns under the Charts basis use the
 * table rows (the UI labels this).
 */
export function basisRows(rows: Placement[], basis: Basis): BasisRow[] {
  if (basis === 'adjusted') return rows.filter((r) => r.include).map((r) => ({ ...r, brand: r.brand_adjusted }));
  return rows.map((r) => ({ ...r, brand: r.brand_reported }));
}

export function emptyBrandValues(v: number | null = 0): BrandValues {
  return { Orange: v, Mascom: v, BTC: v };
}

/**
 * Totals per month and brand. Months with no report are null on every basis.
 * Charts: null where no chart figure exists or the chart is invalid.
 * `reported` lets callers keep gap detection based on the full dataset when
 * toggles have removed rows.
 */
export function totalsByBasis(rows: Placement[], basis: Basis, chartTotals: ChartTotals, months?: string[], reported?: Set<string>): MonthlyTotals {
  const rep = reported ?? reportedMonths(rows, chartTotals);
  const ms = months ?? allMonths(rows, chartTotals);
  const out: MonthlyTotals = {};
  const br = basis === 'charts' ? [] : basisRows(rows, basis);
  for (const m of ms) {
    if (!rep.has(m)) { out[m] = emptyBrandValues(null); continue; }
    if (basis === 'charts') {
      const c = chartTotals[m];
      out[m] = c ? { Orange: c.Orange, Mascom: c.Mascom, BTC: c.BTC } : emptyBrandValues(null);
      continue;
    }
    const v = emptyBrandValues(0);
    for (const r of br) {
      if (r.month !== m || !isBrand(r.brand)) continue;
      v[r.brand] = round2((v[r.brand] ?? 0) + r.cost);
    }
    out[m] = v;
  }
  return out;
}

export function marketTotal(v: BrandValues, brands: readonly Brand[] = BRANDS): number | null {
  const vals = brands.map((b) => v[b]);
  if (vals.some((x) => x === null)) return null;
  return round2(vals.reduce<number>((s, x) => s + (x ?? 0), 0));
}

export function shareOf(v: BrandValues, brand: Brand): number | null {
  const t = marketTotal(v);
  const x = v[brand];
  if (t === null || x === null || t === 0) return null;
  return x / t;
}

/** Percentage change as a fraction. Null when either value is missing or the base is zero. */
export function pctChange(prev: number | null | undefined, cur: number | null | undefined): number | null {
  if (prev === null || prev === undefined || cur === null || cur === undefined || prev === 0) return null;
  return (cur - prev) / prev;
}

export function sumCost(rows: { cost: number }[]): number {
  return round2(rows.reduce((s, r) => s + r.cost, 0));
}

export function groupSum<T extends { cost: number }>(rows: T[], key: (r: T) => string): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), round2((m.get(key(r)) ?? 0) + r.cost));
  return m;
}

export interface ReconRow {
  month: string;
  brand: Brand;
  tables: number;
  charts: number | null;
  adjusted: number;
  chartsVsTables: number | null;
  chartsVsTablesPct: number | null;
  adjustedVsTables: number;
  adjustedVsTablesPct: number | null;
}

/** Reconciliation for reported months only. */
export function reconciliation(rows: Placement[], chartTotals: ChartTotals, months?: string[]): ReconRow[] {
  const rep = reportedMonths(rows, chartTotals);
  const ms = (months ?? allMonths(rows, chartTotals)).filter((m) => rep.has(m));
  const t = totalsByBasis(rows, 'tables', chartTotals, ms, rep);
  const c = totalsByBasis(rows, 'charts', chartTotals, ms, rep);
  const a = totalsByBasis(rows, 'adjusted', chartTotals, ms, rep);
  const out: ReconRow[] = [];
  for (const m of ms)
    for (const b of BRANDS) {
      const tv = t[m][b] ?? 0;
      const cv = c[m][b];
      const av = a[m][b] ?? 0;
      out.push({
        month: m, brand: b, tables: tv, charts: cv, adjusted: av,
        chartsVsTables: cv === null ? null : round2(cv - tv),
        chartsVsTablesPct: cv === null ? null : pctChange(tv, cv),
        adjustedVsTables: round2(av - tv),
        adjustedVsTablesPct: pctChange(tv, av),
      });
    }
  return out;
}

export function sourceRange(tables: number | null, charts: number | null): [number, number] | null {
  const vals = [tables, charts].filter((x): x is number => x !== null);
  if (!vals.length) return null;
  return [Math.min(...vals), Math.max(...vals)];
}

/** Materiality rule: a move counts when it exceeds 25% and both sources agree on direction and size. */
export const MATERIALITY = 0.25;
export function isMaterial(tablesChange: number | null, chartsChange: number | null): boolean {
  if (tablesChange === null || chartsChange === null) return false;
  return Math.abs(tablesChange) > MATERIALITY && Math.abs(chartsChange) > MATERIALITY && Math.sign(tablesChange) === Math.sign(chartsChange);
}

/** The calendar month before m, if it is in the list and reported. */
export function previousMonth(m: string, months: string[]): string | null {
  const i = months.indexOf(m);
  return i > 0 ? months[i - 1] : null;
}
