import { BRANDS, type Basis, type Brand, type ChartTotals, type Placement } from './types';
import { basisRows, groupSum, marketTotal, pctChange, reportedMonths, round2, totalsByBasis } from './bases';

export interface MonthRow {
  month: string;
  Orange: number | null;
  Mascom: number | null;
  BTC: number | null;
  total: number | null;
}

export function monthRows(rows: Placement[], basis: Basis, chartTotals: ChartTotals, months: string[], reported?: Set<string>): MonthRow[] {
  const t = totalsByBasis(rows, basis, chartTotals, months, reported);
  return months.map((m) => ({ month: m, ...t[m], total: marketTotal(t[m]) }));
}

/** Cumulative brand totals over a set of months, skipping months with no figure. */
export function cumulative(rows: Placement[], basis: Basis, chartTotals: ChartTotals, months: string[], reported?: Set<string>) {
  const rep = reported ?? reportedMonths(rows, chartTotals);
  const mr = monthRows(rows, basis, chartTotals, months, rep).filter((r) => r.total !== null);
  const sum = (b: Brand) => round2(mr.reduce((s, r) => s + (r[b] ?? 0), 0));
  const v = { Orange: sum('Orange'), Mascom: sum('Mascom'), BTC: sum('BTC') };
  const total = round2(v.Orange + v.Mascom + v.BTC);
  const invalid = months.filter((m) => rep.has(m) && !mr.some((r) => r.month === m));
  return { ...v, total, monthsCounted: mr.length, invalid, share: (b: Brand) => (total ? v[b] / total : null) };
}

export function spendBy(rows: Placement[], basis: Basis, months: string[], brand: Brand, key: 'product_group' | 'product_clean' | 'publication') {
  const r = basisRows(rows, basis).filter((x) => x.brand === brand && months.includes(x.month));
  return [...groupSum(r, (x) => x[key]).entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}

export function productTotal(rows: Placement[], basis: Basis, months: string[], brand: Brand, test: (p: Placement) => boolean) {
  return round2(basisRows(rows, basis).filter((x) => x.brand === brand && months.includes(x.month) && test(x)).reduce((s, x) => s + x.cost, 0));
}

export function change(rows: Placement[], basis: Basis, chartTotals: ChartTotals, brand: Brand | 'market', from: string, to: string, reported?: Set<string>) {
  const t = totalsByBasis(rows, basis, chartTotals, [from, to], reported);
  const get = (m: string) => (brand === 'market' ? marketTotal(t[m]) : t[m][brand]);
  return { from: get(from), to: get(to), pct: pctChange(get(from), get(to)) };
}

export const isOYM = (p: Placement) => p.product_clean === 'Own Your Mark';
export { BRANDS };
