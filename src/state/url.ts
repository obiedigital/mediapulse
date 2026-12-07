import { useCallback, useSyncExternalStore } from 'react';
import { BASES, BRANDS, type Basis, type Brand } from '../data/types';

export const PAGES = ['summary', 'history', 'market', 'competitors', 'orange', 'ads', 'trends', 'quality', 'managers', 'scorecard', 'learn'] as const;
export type Page = (typeof PAGES)[number];

export interface UrlState {
  page: Page;
  from: string | null;
  to: string | null;
  brand: Brand | 'all';
  basis: Basis;
  tab: string | null;
  /** Treat June 2026 value-add as paid (default true). */
  valueAdd: boolean;
  /** Exclude corporate notices (default false). */
  exclCorp: boolean;
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
}
const getHash = () => window.location.hash;

export function parseHash(hash: string): UrlState {
  const h = hash.replace(/^#\/?/, '');
  const [path, query = ''] = h.split('?');
  const q = new URLSearchParams(query);
  const page = (PAGES as readonly string[]).includes(path) ? (path as Page) : 'summary';
  const brand = q.get('brand');
  const basis = q.get('basis');
  return {
    page,
    from: q.get('from'),
    to: q.get('to'),
    brand: brand && (BRANDS as readonly string[]).includes(brand) ? (brand as Brand) : 'all',
    basis: basis && (BASES as readonly string[]).includes(basis) ? (basis as Basis) : 'adjusted',
    tab: q.get('tab'),
    valueAdd: q.get('va') !== '0',
    exclCorp: q.get('corp') === 'excl',
  };
}

export function buildHash(s: UrlState): string {
  const q = new URLSearchParams();
  if (s.from) q.set('from', s.from);
  if (s.to) q.set('to', s.to);
  if (s.brand !== 'all') q.set('brand', s.brand);
  if (s.basis !== 'adjusted') q.set('basis', s.basis);
  if (s.tab) q.set('tab', s.tab);
  if (!s.valueAdd) q.set('va', '0');
  if (s.exclCorp) q.set('corp', 'excl');
  const qs = q.toString();
  return `#/${s.page}${qs ? `?${qs}` : ''}`;
}

export function useUrlState(): [UrlState, (patch: Partial<UrlState>) => void] {
  const hash = useSyncExternalStore(subscribe, getHash, () => '');
  const state = parseHash(hash);
  const set = useCallback((patch: Partial<UrlState>) => {
    const next = { ...parseHash(window.location.hash), ...patch };
    if (patch.page && patch.tab === undefined) next.tab = null;
    window.location.hash = buildHash(next);
  }, []);
  return [state, set];
}

export function hrefFor(state: UrlState, patch: Partial<UrlState>): string {
  const next = { ...state, ...patch };
  if (patch.page && patch.tab === undefined) next.tab = null;
  return buildHash(next);
}
