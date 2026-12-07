import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { BASE_ROWS } from '../data/baseData';
import { CHART_TOTALS } from '../data/chartTotals';
import { allMonths, basisRows, totalsByBasis, type BasisRow } from '../data/bases';
import type { Basis, Brand, ChartTotals, MonthlyTotals, Placement } from '../data/types';
import { useUrlState, type UrlState } from './url';

interface Upload {
  name: string;
  rows: Placement[];
  chartTotals: ChartTotals;
}

interface DataCtx {
  url: UrlState;
  setUrl: (p: Partial<UrlState>) => void;
  /** All rows, base plus uploads. */
  rows: Placement[];
  chartTotals: ChartTotals;
  /** Every month available. */
  months: string[];
  /** Months inside the selected range. */
  selMonths: string[];
  basis: Basis;
  brand: Brand | 'all';
  /** Totals per month (all months) for the selected basis. */
  totals: MonthlyTotals;
  totalsFor: (b: Basis) => MonthlyTotals;
  /** Breakdown rows for the selected basis and month range (brand filter not applied). */
  scopedRows: BasisRow[];
  uploads: Upload[];
  addUpload: (u: Upload) => void;
  clearUploads: () => void;
}

const Ctx = createContext<DataCtx | null>(null);
const STORAGE_KEY = 'obmi-uploads-v1';

function loadUploads(): Upload[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Upload[]) : [];
  } catch {
    return [];
  }
}

export function DataProvider({ children }: { children: ReactNode }) {
  const [url, setUrl] = useUrlState();
  const [uploads, setUploads] = useState<Upload[]>(loadUploads);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(uploads));
    } catch {
      /* storage full or blocked: uploads stay for this session only */
    }
  }, [uploads]);

  const rows = useMemo(() => [...BASE_ROWS, ...uploads.flatMap((u) => u.rows)], [uploads]);
  const chartTotals = useMemo(() => Object.assign({}, CHART_TOTALS, ...uploads.map((u) => u.chartTotals)) as ChartTotals, [uploads]);
  const months = useMemo(() => allMonths(rows, chartTotals), [rows, chartTotals]);

  const selMonths = useMemo(() => {
    const from = url.from && months.includes(url.from) ? url.from : months[0];
    const to = url.to && months.includes(url.to) ? url.to : months[months.length - 1];
    const [a, b] = from <= to ? [from, to] : [to, from];
    return months.filter((m) => m >= a && m <= b);
  }, [months, url.from, url.to]);

  const totalsFor = useCallback((b: Basis) => totalsByBasis(rows, b, chartTotals, months), [rows, chartTotals, months]);
  const totals = useMemo(() => totalsFor(url.basis), [totalsFor, url.basis]);
  const scopedRows = useMemo(() => basisRows(rows, url.basis).filter((r) => selMonths.includes(r.month)), [rows, url.basis, selMonths]);

  const addUpload = useCallback((u: Upload) => setUploads((prev) => [...prev.filter((p) => p.name !== u.name), u]), []);
  const clearUploads = useCallback(() => setUploads([]), []);

  const value: DataCtx = {
    url, setUrl, rows, chartTotals, months, selMonths, basis: url.basis, brand: url.brand,
    totals, totalsFor, scopedRows, uploads, addUpload, clearUploads,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useData(): DataCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useData outside DataProvider');
  return c;
}
