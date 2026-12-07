import { BRANDS, type Basis, type Brand, type BrandValues, type ChartTotals, type MonthlyTotals, type Placement } from './types';

export const round2 = (n: number) => Math.round(n * 100) / 100;

export type BasisRow = Placement & { brand: string };

export function isBrand(b: string): b is Brand {
  return (BRANDS as readonly string[]).includes(b);
}

/** Every month present in the rows or in the chart totals, sorted. */
export function allMonths(rows: Placement[], chartTotals: ChartTotals): string[] {
  return [...new Set([...rows.map((r) => r.month), ...Object.keys(chartTotals)])].sort();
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

export function totalsByBasis(rows: Placement[], basis: Basis, chartTotals: ChartTotals, months?: string[]): MonthlyTotals {
  const ms = months ?? allMonths(rows, chartTotals);
  const out: MonthlyTotals = {};
  for (const m of ms) {
    if (basis === 'charts') {
      const c = chartTotals[m];
      out[m] = c ? { Orange: c.Orange, Mascom: c.Mascom, BTC: c.BTC } : emptyBrandValues(null);
      continue;
    }
    const v = emptyBrandValues(0);
    for (const r of basisRows(rows, basis)) {
      if (r.month !== m || !isBrand(r.brand)) continue;
      v[r.brand] = round2((v[r.brand] ?? 0) + r.cost);
    }
    out[m] = v;
  }
  return out;
}

export function marketTotal(v: BrandValues, brands: readonly Brand[] = BRANDS): number | null {
  const vals = brands.map((b) => v[b]);
  if (vals.every((x) => x === null)) return null;
  return round2(vals.reduce<number>((s, x) => s + (x ?? 0), 0));
}

export function shareOf(v: BrandValues, brand: Brand): number | null {
  const t = marketTotal(v);
  const x = v[brand];
  if (t === null || x === null || t === 0) return null;
  return x / t;
}

/** Percentage change as a fraction. Null when the base is missing or zero. */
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

export function reconciliation(rows: Placement[], chartTotals: ChartTotals, months?: string[]): ReconRow[] {
  const ms = months ?? allMonths(rows, chartTotals);
  const t = totalsByBasis(rows, 'tables', chartTotals, ms);
  const c = totalsByBasis(rows, 'charts', chartTotals, ms);
  const a = totalsByBasis(rows, 'adjusted', chartTotals, ms);
  const out: ReconRow[] = [];
  for (const m of ms)
    for (const b of BRANDS) {
      const tv = t[m][b] ?? 0;
      const cv = c[m][b];
      const av = a[m][b] ?? 0;
      out.push({
        month: m,
        brand: b,
        tables: tv,
        charts: cv,
        adjusted: av,
        chartsVsTables: cv === null ? null : round2(cv - tv),
        chartsVsTablesPct: cv === null ? null : pctChange(tv, cv),
        adjustedVsTables: round2(av - tv),
        adjustedVsTablesPct: pctChange(tv, av),
      });
    }
  return out;
}

/** Spend range across the two report sources (tables and charts) for a month. */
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
