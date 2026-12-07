import { describe, expect, it } from 'vitest';
import { BASE_ROWS } from './baseData';
import { CHART_TOTALS } from './chartTotals';
import { isMaterial, marketTotal, pctChange, reconciliation, totalsByBasis } from './bases';
import type { Brand } from './types';

const MONTHS = ['2026-07', '2026-08', '2026-09', '2026-10'];

const EXPECTED_ADJUSTED: Record<Brand, number[]> = {
  Mascom: [139444.56, 158277.2, 130844.56, 160214.92],
  BTC: [73530, 79605, 208482.92, 88140],
  Orange: [0, 0, 0, 0],
};
const EXPECTED_CHARTS: Record<Brand, number[]> = {
  Mascom: [147039.54, 152259.2, 120374.56, 347898.2],
  BTC: [93610, 86780, 194750.92, 118287.92],
  Orange: [0, 0, 9210, 0],
};
const EXPECTED_TABLES: Record<Brand, number[]> = {
  Mascom: [139444.56, 158277.2, 130844.56, 184095.56],
  BTC: [73530, 85125, 214002.92, 103933],
  Orange: [0, 0, 9210, 0],
};

function check(basis: 'adjusted' | 'charts' | 'tables', expected: Record<Brand, number[]>) {
  const t = totalsByBasis(BASE_ROWS, basis, CHART_TOTALS, MONTHS);
  for (const b of Object.keys(expected) as Brand[])
    MONTHS.forEach((m, i) => {
      expect(t[m][b], `${basis} ${b} ${m}`).toBeCloseTo(expected[b][i], 2);
    });
}

describe('dataset', () => {
  it('has 129 placements', () => expect(BASE_ROWS).toHaveLength(129));
  it('has no unparsed costs', () => expect(BASE_ROWS.every((r) => Number.isFinite(r.cost) && r.cost > 0)).toBe(true));
});

describe('three bases (build fails if these drift)', () => {
  it('adjusted matches the agreed figures', () => check('adjusted', EXPECTED_ADJUSTED));
  it('charts match the reports’ headline totals', () => check('charts', EXPECTED_CHARTS));
  it('tables match the sum of all rows by brand_reported', () => check('tables', EXPECTED_TABLES));
});

describe('figures quoted in the copy', () => {
  const t = totalsByBasis(BASE_ROWS, 'tables', CHART_TOTALS, MONTHS);
  const c = totalsByBasis(BASE_ROWS, 'charts', CHART_TOTALS, MONTHS);
  it('October Mascom tables vs charts gap is P163,803', () => {
    expect(Math.round((c['2026-10'].Mascom ?? 0) - (t['2026-10'].Mascom ?? 0))).toBe(163803);
  });
  it('October market: charts +44%, tables -19%', () => {
    expect(Math.round((pctChange(marketTotal(c['2026-09']), marketTotal(c['2026-10'])) ?? 0) * 100)).toBe(44);
    expect(Math.round((pctChange(marketTotal(t['2026-09']), marketTotal(t['2026-10'])) ?? 0) * 100)).toBe(-19);
  });
  it('BTC AGM notices total P58,096', () => {
    const agm = BASE_ROWS.filter((r) => r.product_clean === 'AGM Notice').reduce((s, r) => s + r.cost, 0);
    expect(Math.round(agm)).toBe(58096);
  });
  it('Own Your Mark is about 48% of BTC table spend', () => {
    const btc = BASE_ROWS.filter((r) => r.brand_reported === 'BTC');
    const oym = btc.filter((r) => r.product_clean.toLowerCase() === 'own your mark');
    const share = oym.reduce((s, r) => s + r.cost, 0) / btc.reduce((s, r) => s + r.cost, 0);
    expect(Math.round(share * 100)).toBe(48);
  });
  it('reconciliation produces one row per brand per month', () => {
    expect(reconciliation(BASE_ROWS, CHART_TOTALS, MONTHS)).toHaveLength(12);
  });
  it('materiality needs both sources above 25% in the same direction', () => {
    expect(isMaterial(-0.19, 0.44)).toBe(false);
    expect(isMaterial(-0.51, -0.39)).toBe(true);
  });
});
