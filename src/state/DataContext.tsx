import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { BASE_ROWS } from '../data/baseData';
import { CHART_TOTALS } from '../data/summary';
import { allMonths, basisRows, monthStatus, prepareRows, reportedMonths, totalsByBasis, type BasisRow } from '../data/bases';
import type { Basis, Brand, ChartTotals, MonthStatus, MonthlyTotals, Placement, RowOptions } from '../data/types';
import { useUrlState, type UrlState } from './url';

interface Upload {
  name: string;
  rows: Placement[];
  chartTotals: ChartTotals;
}

interface DataCtx {
  url: UrlState;
  setUrl: (p: Partial<UrlState>) => void;
  /** All rows (base plus uploads) before toggles. */
  rawRows: Placement[];
  /** Rows after the global toggles and group overrides. Use this for every figure. */
  rows: Placement[];
  chartTotals: ChartTotals;
  /** Every calendar month, gaps included. */
  months: string[];
  /** Months with a report. */
  reported: Set<string>;
  /** Calendar months inside the selected range, gaps included. */
  selMonths: string[];
  /** Reported months inside the selected range. */
  selReported: string[];
  basis: Basis;
  brand: Brand | 'all';
  opts: RowOptions;
  totals: MonthlyTotals;
  totalsFor: (b: Basis, months?: string[]) => MonthlyTotals;
  status: (m: string, b?: Basis) => MonthStatus;
  scopedRows: BasisRow[];
  uploads: Upload[];
  addUpload: (u: Upload) => void;
  clearUploads: () => void;
  groupOverrides: Record<string, string>;
  setGroupOverride: (product: string, group: string | null) => void;
  resetGroupOverrides: () => void;
}

const Ctx = createContext<DataCtx | null>(null);
const UPLOAD_KEY = 'obmi-uploads-v2';
const GROUP_KEY = 'obmi-group-overrides-v1';

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage blocked: keep for this session only */
  }
}

export function DataProvider({ children }: { children: ReactNode }) {
  const [url, setUrl] = useUrlState();
  const [uploads, setUploads] = useState<Upload[]>(() => load(UPLOAD_KEY, []));
  const [groupOverrides, setGroupOverrides] = useState<Record<string, string>>(() => load(GROUP_KEY, {}));
  useEffect(() => save(UPLOAD_KEY, uploads), [uploads]);
  useEffect(() => save(GROUP_KEY, groupOverrides), [groupOverrides]);

  const rawRows = useMemo(() => [...BASE_ROWS, ...uploads.flatMap((u) => u.rows)], [uploads]);
  const opts: RowOptions = useMemo(() => ({ valueAddPaid: url.valueAdd, includeCorporate: !url.exclCorp, groupOverrides }), [url.valueAdd, url.exclCorp, groupOverrides]);
  const rows = useMemo(() => prepareRows(rawRows, opts), [rawRows, opts]);
  const chartTotals = useMemo(() => Object.assign({}, CHART_TOTALS, ...uploads.map((u) => u.chartTotals)) as ChartTotals, [uploads]);
  const reported = useMemo(() => reportedMonths(rawRows, chartTotals), [rawRows, chartTotals]);
  const months = useMemo(() => allMonths(rawRows, chartTotals), [rawRows, chartTotals]);

  const selMonths = useMemo(() => {
    const from = url.from && months.includes(url.from) ? url.from : months[0];
    const to = url.to && months.includes(url.to) ? url.to : months[months.length - 1];
    const [a, b] = from <= to ? [from, to] : [to, from];
    return months.filter((m) => m >= a && m <= b);
  }, [months, url.from, url.to]);
  const selReported = useMemo(() => selMonths.filter((m) => reported.has(m)), [selMonths, reported]);

  const totalsFor = useCallback((b: Basis, ms?: string[]) => totalsByBasis(rows, b, chartTotals, ms ?? months, reported), [rows, chartTotals, months, reported]);
  const totals = useMemo(() => totalsFor(url.basis), [totalsFor, url.basis]);
  const status = useCallback((m: string, b?: Basis) => monthStatus(m, b ?? url.basis, reported, chartTotals), [url.basis, reported, chartTotals]);
  const scopedRows = useMemo(() => basisRows(rows, url.basis).filter((r) => selMonths.includes(r.month)), [rows, url.basis, selMonths]);

  const addUpload = useCallback((u: Upload) => setUploads((prev) => [...prev.filter((p) => p.name !== u.name), u]), []);
  const clearUploads = useCallback(() => setUploads([]), []);
  const setGroupOverride = useCallback((product: string, group: string | null) => setGroupOverrides((prev) => {
    const next = { ...prev };
    if (group === null) delete next[product];
    else next[product] = group;
    return next;
  }), []);
  const resetGroupOverrides = useCallback(() => setGroupOverrides({}), []);

  const value: DataCtx = {
    url, setUrl, rawRows, rows, chartTotals, months, reported, selMonths, selReported, basis: url.basis, brand: url.brand, opts,
    totals, totalsFor, status, scopedRows, uploads, addUpload, clearUploads, groupOverrides, setGroupOverride, resetGroupOverrides,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useData(): DataCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useData outside DataProvider');
  return c;
}
