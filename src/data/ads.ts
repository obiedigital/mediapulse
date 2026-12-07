import ADS_JSON from './ads.json';
import { parseReportDate } from './dates';
import type { Placement } from './types';

/** One ad creative as pictured on a report's "Print Overview" slide. */
export interface AdCreative {
  id: string;
  month: string;
  brand: string;
  slide: number;
  source: string;
  /** Path relative to the site root, e.g. ads/2026-07-btc-s25-1.jpg */
  file: string;
  width: number;
  height: number;
  /** Insertions as captioned under the picture, verbatim apart from spacing. */
  caption: string[];
}

export interface CaptionLine {
  raw: string;
  publication: string | null;
  date: string | null;
  /** Placement rows with the same brand, month, publication and date. */
  matches: Placement[];
}

export interface MatchedAd extends AdCreative {
  lines: CaptionLine[];
  /** Products named on the matched table lines, most frequent first. */
  products: string[];
  /** Matched rate-card value (each placement counted once). */
  value: number;
  placementIds: number[];
}

export const ADS: AdCreative[] = ADS_JSON as AdCreative[];
/** Months that have pictures: only the Jul to Oct 2026 PowerPoint reports carry them. */
export const AD_MONTHS = [...new Set(ADS.map((a) => a.month))].sort();

export const normPub = (p: string) => p.toLowerCase().replace(/[^a-z]/g, '');

/** Split "Business Weekly 10th July 2026" into publication and ISO date. */
export function parseCaptionLine(raw: string, month: string): { publication: string | null; date: string | null } {
  const m = raw.match(/^(.*?)\s*(\d{1,2}(?:st|nd|rd|th)?\s*[A-Za-z]+\s+\d{4})\s*$/);
  if (!m) return { publication: null, date: null };
  const { date } = parseReportDate(m[2], month);
  return { publication: m[1].trim() || null, date };
}

export function matchAds(ads: AdCreative[], rows: Placement[]): MatchedAd[] {
  const index = new Map<string, Placement[]>();
  for (const r of rows) {
    if (!r.date) continue;
    const k = `${r.brand_reported}|${r.month}|${normPub(r.publication)}|${r.date}`;
    const list = index.get(k);
    if (list) list.push(r); else index.set(k, [r]);
  }
  return ads.map((ad) => {
    const lines: CaptionLine[] = ad.caption.map((raw) => {
      const { publication, date } = parseCaptionLine(raw, ad.month);
      const matches = publication && date ? index.get(`${ad.brand}|${ad.month}|${normPub(publication)}|${date}`) ?? [] : [];
      return { raw, publication, date, matches };
    });
    const seen = new Map<number, Placement>();
    for (const l of lines) for (const p of l.matches) seen.set(p.id, p);
    const counts = new Map<string, number>();
    for (const p of seen.values()) counts.set(p.product_clean, (counts.get(p.product_clean) ?? 0) + 1);
    const products = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
    const value = [...seen.values()].reduce((s, p) => s + p.cost, 0);
    return { ...ad, lines, products, value: Math.round(value * 100) / 100, placementIds: [...seen.keys()] };
  });
}

/** placement id -> ids of creatives whose caption names it. */
export function creativesByPlacement(matched: MatchedAd[]): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const a of matched) for (const id of a.placementIds) out.set(id, [...(out.get(id) ?? []), a.id]);
  return out;
}
