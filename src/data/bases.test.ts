import { describe, expect, it } from 'vitest';
import { BASE_ROWS } from './baseData';
import { CHART_TOTALS, INVALID_CHART_MONTHS, SUMMARY } from './summary';
import { allMonths, isMaterial, marketTotal, pctChange, prepareRows, reconciliation, shareOf, totalsByBasis } from './bases';
import { DEFAULT_ROW_OPTIONS, type Brand } from './types';

const MONTHS = ['2025-10', '2025-11', '2025-12', '2026-01', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'];

const EXPECTED_ADJUSTED: Record<Brand, number[]> = {
  Orange: [151093.23, 151977.6, 83269.43, 119937.6, 122257.6, 171029.5, 81902.52, 0, 0, 0, 0],
  Mascom: [152550.56, 149612.2, 101910.92, 125524.28, 152472.2, 158033.2, 159229.56, 139444.56, 158277.2, 130844.56, 160214.92],
  BTC: [157911.64, 162293.48, 101311.64, 29060, 77512.28, 193116.2, 156015.14, 73530, 79605, 208482.92, 88140],
};

describe('dataset', () => {
  it('has 442 placements', () => expect(BASE_ROWS).toHaveLength(442));
  it('has no unparsed costs', () => expect(BASE_ROWS.every((r) => Number.isFinite(r.cost) && r.cost > 0)).toBe(true));
  it('spans Oct 2025 to Oct 2026 with Feb and Mar 2026 as gaps', () => {
    const ms = allMonths(BASE_ROWS, CHART_TOTALS);
    expect(ms[0]).toBe('2025-10');
    expect(ms[ms.length - 1]).toBe('2026-10');
    expect(ms).toHaveLength(13);
    expect(ms.filter((m) => !MONTHS.includes(m))).toEqual(['2026-02', '2026-03']);
  });
  it('has 11 Unclassified Orange rows', () => {
    expect(BASE_ROWS.filter((r) => r.brand_adjusted === 'Orange' && r.product_group === 'Unclassified')).toHaveLength(11);
  });
});

describe('three bases (build fails if these drift)', () => {
  const adj = totalsByBasis(BASE_ROWS, 'adjusted', CHART_TOTALS);
  const tab = totalsByBasis(BASE_ROWS, 'tables', CHART_TOTALS);
  const cha = totalsByBasis(BASE_ROWS, 'charts', CHART_TOTALS);
  it('adjusted matches the agreed figures', () => {
    for (const b of Object.keys(EXPECTED_ADJUSTED) as Brand[])
      MONTHS.forEach((m, i) => expect(adj[m][b], `adjusted ${b} ${m}`).toBeCloseTo(EXPECTED_ADJUSTED[b][i], 2));
  });
  it('adjusted and tables agree with the monthly summary file', () => {
    for (const s of SUMMARY) {
      expect(adj[s.month][s.brand], `adjusted ${s.brand} ${s.month}`).toBeCloseTo(s.adjusted, 2);
      expect(tab[s.month][s.brand], `tables ${s.brand} ${s.month}`).toBeCloseTo(s.tables, 2);
    }
  });
  it('charts use report_headline_chart_bwp and blank May 2026', () => {
    expect(cha['2026-10'].Mascom).toBeCloseTo(347898.2, 2);
    expect(cha['2025-10'].Mascom).toBeCloseTo(161847.2, 2);
    expect(cha['2026-05']).toEqual({ Orange: null, Mascom: null, BTC: null });
    expect(Object.keys(INVALID_CHART_MONTHS)).toEqual(['2026-05']);
  });
  it('gap months are null on every basis', () => {
    for (const t of [adj, tab, cha]) for (const m of ['2026-02', '2026-03']) expect(t[m]).toEqual({ Orange: null, Mascom: null, BTC: null });
  });
  it('July to October 2026 tables are unchanged', () => {
    expect(tab['2026-10'].Mascom).toBeCloseTo(184095.56, 2);
    expect(tab['2026-09'].BTC).toBeCloseTo(214002.92, 2);
    expect(tab['2026-09'].Orange).toBeCloseTo(9210, 2);
  });
});

describe('toggles', () => {
  it('June value-add: Orange share 20.6% on, 0% off', () => {
    const on = totalsByBasis(prepareRows(BASE_ROWS, DEFAULT_ROW_OPTIONS), 'adjusted', CHART_TOTALS);
    const off = totalsByBasis(prepareRows(BASE_ROWS, { ...DEFAULT_ROW_OPTIONS, valueAddPaid: false }), 'adjusted', CHART_TOTALS);
    expect(Math.round((shareOf(on['2026-06'], 'Orange') ?? 0) * 1000) / 10).toBe(20.6);
    expect(shareOf(off['2026-06'], 'Orange')).toBe(0);
  });
  it('excluding corporate notices removes the summary corporate column', () => {
    const ex = totalsByBasis(prepareRows(BASE_ROWS, { ...DEFAULT_ROW_OPTIONS, includeCorporate: false }), 'adjusted', CHART_TOTALS);
    for (const s of SUMMARY) expect(ex[s.month][s.brand]).toBeCloseTo(s.adjusted - s.corporate, 2);
  });
  it('group overrides re-map products', () => {
    const r = prepareRows(BASE_ROWS, { ...DEFAULT_ROW_OPTIONS, groupOverrides: { AMI: 'Mobile money' } });
    expect(r.filter((x) => x.product_clean === 'AMI').every((x) => x.product_group === 'Mobile money')).toBe(true);
  });
});

describe('figures quoted in the copy', () => {
  const t = totalsByBasis(BASE_ROWS, 'tables', CHART_TOTALS);
  const c = totalsByBasis(BASE_ROWS, 'charts', CHART_TOTALS);
  const a = totalsByBasis(BASE_ROWS, 'adjusted', CHART_TOTALS);
  it('October Mascom tables vs charts gap is P163,803', () => {
    expect(Math.round((c['2026-10'].Mascom ?? 0) - (t['2026-10'].Mascom ?? 0))).toBe(163803);
  });
  it('October market: charts +44%, tables -19%', () => {
    expect(Math.round((pctChange(marketTotal(c['2026-09']), marketTotal(c['2026-10'])) ?? 0) * 100)).toBe(44);
    expect(Math.round((pctChange(marketTotal(t['2026-09']), marketTotal(t['2026-10'])) ?? 0) * 100)).toBe(-19);
  });
  it('Orange share was 29% to 44% Oct 2025 to May 2026, 21% in June, then 0%', () => {
    const s = (m: string) => Math.round((shareOf(a[m], 'Orange') ?? -1) * 100);
    const before = ['2025-10', '2025-11', '2025-12', '2026-01', '2026-04', '2026-05'].map(s);
    expect(Math.min(...before)).toBe(29);
    expect(Math.max(...before)).toBe(44);
    expect(s('2026-06')).toBe(21);
    expect(['2026-07', '2026-08', '2026-09', '2026-10'].map(s)).toEqual([0, 0, 0, 0]);
  });
  it('BTC January 2026 is P29,060 and an 11% share', () => {
    expect(a['2026-01'].BTC).toBeCloseTo(29060, 2);
    expect(Math.round((shareOf(a['2026-01'], 'BTC') ?? 0) * 100)).toBe(11);
  });
  it('December 2025 market is about P286k', () => expect(Math.round((marketTotal(a['2025-12']) ?? 0) / 1000)).toBe(286));
  it('BTC AGM notices total P58,096', () => {
    expect(Math.round(BASE_ROWS.filter((r) => r.product_clean === 'AGM Notice').reduce((s, r) => s + r.cost, 0))).toBe(58096);
  });
  it('Own Your Mark is about 48% of BTC table spend, Jul to Oct 2026', () => {
    const jo = BASE_ROWS.filter((r) => r.brand_reported === 'BTC' && r.month >= '2026-07');
    const oym = jo.filter((r) => r.product_clean === 'Own Your Mark');
    expect(Math.round((oym.reduce((s, r) => s + r.cost, 0) / jo.reduce((s, r) => s + r.cost, 0)) * 100)).toBe(48);
  });
  it('reconciliation covers reported months only', () => {
    expect(reconciliation(BASE_ROWS, CHART_TOTALS)).toHaveLength(33);
  });
  it('materiality needs both sources above 25% in the same direction', () => {
    expect(isMaterial(-0.19, 0.44)).toBe(false);
    expect(isMaterial(-0.51, -0.39)).toBe(true);
  });
});
