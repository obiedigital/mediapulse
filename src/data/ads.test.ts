import { describe, expect, it } from 'vitest';
import { ADS, AD_MONTHS, matchAds, parseCaptionLine, creativesByPlacement } from './ads';
import { BASE_ROWS } from './baseData';

describe('ad creatives', () => {
  const matched = matchAds(ADS, BASE_ROWS);
  it('extracts 67 creatives from the Jul to Oct 2026 reports', () => {
    expect(ADS.length).toBe(67);
    expect(AD_MONTHS).toEqual(['2026-07', '2026-08', '2026-09', '2026-10']);
  });
  it('parses caption lines', () => {
    expect(parseCaptionLine('Sunday Standard11th October 2026', '2026-10')).toEqual({ publication: 'Sunday Standard', date: '2026-10-11' });
    expect(parseCaptionLine('Business Weekly 24th July 2926', '2026-07')).toEqual({ publication: 'Business Weekly', date: '2026-07-24' });
  });
  it('links captions to placement rows', () => {
    const sip = matched.find((a) => a.id === '2026-07-mascom-s15-1')!;
    expect(sip.products).toEqual(['SIP Trunking']);
    const byP = creativesByPlacement(matched);
    const julToOct = BASE_ROWS.filter((r) => r.month >= '2026-07' && r.month <= '2026-10' && r.brand_reported !== 'Orange');
    const linked = julToOct.filter((r) => byP.has(r.id)).length;
    expect(julToOct.length).toBe(128);
    expect(linked).toBe(98);
  });
});
