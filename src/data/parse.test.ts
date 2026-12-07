import { describe, expect, it } from 'vitest';
import { parseCsv } from './parse';
import { parseReportDate } from './dates';

describe('parseCsv', () => {
  it('reports missing columns', () => {
    const r = parseCsv('month,week\n2026-11,1');
    expect(r.missingColumns).toContain('cost_ratecard_bwp');
    expect(r.rows).toHaveLength(0);
  });
  it('parses a valid row', () => {
    const csv = 'month,week,brand_reported,brand_adjusted,product_raw,product_clean,product_group,publication,date_raw,size,cost_ratecard_bwp,quality_flag,include_in_adjusted,source_slide\n2026-11,1,BTC,BTC,X,X,Product & promo,Mmegi,6th November 2026,8x7 full colour,"1,000",,yes,3';
    const r = parseCsv(csv, 'upload.csv');
    expect(r.missingColumns).toHaveLength(0);
    expect(r.errors).toHaveLength(0);
    expect(r.rows[0].cost).toBe(1000);
    expect(r.rows[0].date).toBe('2026-11-06');
  });
});

describe('parseReportDate', () => {
  it('handles double spaces', () => expect(parseReportDate('28th  August 2026', '2026-08')).toEqual({ date: '2026-08-28', mismatch: false }));
  it('flags a year typo but keeps the report month', () => expect(parseReportDate('28th August 2027', '2026-08')).toEqual({ date: '2026-08-28', mismatch: true }));
});
