import { describe, expect, it } from 'vitest';
import { parseCsv } from './parse';
import { parseReportDate } from './dates';
import { cleanProduct } from './productAliases';

const HEAD = 'month,week,brand_reported,brand_adjusted,product_raw,product_group,is_corporate,publication,date_raw,size,cost_ratecard_bwp,quality_flag,include_in_adjusted,source';

describe('parseCsv', () => {
  it('reports missing columns', () => {
    const r = parseCsv('month,week\n2026-11,1');
    expect(r.missingColumns).toContain('cost_ratecard_bwp');
    expect(r.rows).toHaveLength(0);
  });
  it('parses a valid row', () => {
    const r = parseCsv(`${HEAD}\n2026-11,1,BTC,BTC,X,Bundles & promos,no,Mmegi,6th November 2026,8x7 full colour,"1,000",date_suspect (scan),yes,2026-11 p.3`, 'upload.csv');
    expect(r.missingColumns).toHaveLength(0);
    expect(r.errors).toHaveLength(0);
    expect(r.rows[0].cost).toBe(1000);
    expect(r.rows[0].date).toBe('2026-11-06');
    expect(r.rows[0].flag).toBe('date_suspect');
  });
});

describe('helpers', () => {
  it('handles double spaces in dates', () => expect(parseReportDate('28th  August 2026', '2026-08')).toEqual({ date: '2026-08-28', mismatch: false }));
  it('flags a year typo but keeps the report month', () => expect(parseReportDate('28th August 2027', '2026-08')).toEqual({ date: '2026-08-28', mismatch: true }));
  it('accepts a missing space after the ordinal', () => expect(parseReportDate('10thApril 2026', '2026-04')).toEqual({ date: '2026-04-10', mismatch: false }));
  it('cleans product spellings', () => {
    expect(cleanProduct('SIP Trucking')).toBe('SIP Trunking');
    expect(cleanProduct('Max it App')).toBe('MaxIt');
    expect(cleanProduct('Own Your Mark l')).toBe('Own Your Mark');
  });
});
