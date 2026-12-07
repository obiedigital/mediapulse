import Papa from 'papaparse';
import summaryText from '../../data/orange_media_monthly_summary_oct2025_oct2026.csv?raw';
import { BRANDS, type Brand, type ChartTotals } from './types';

export interface SummaryRow {
  month: string;
  brand: Brand;
  tables: number;
  statedWeekly: number;
  chart: number;
  chartValid: boolean;
  chartValidText: string;
  adjusted: number;
  corporate: number;
  placements: number;
}

export const SUMMARY: SummaryRow[] = Papa.parse<Record<string, string>>(summaryText.trim(), { header: true, skipEmptyLines: true }).data
  .filter((r) => (BRANDS as readonly string[]).includes(r.brand))
  .map((r) => ({
    month: r.month,
    brand: r.brand as Brand,
    tables: Number(r.sum_of_table_lines_bwp),
    statedWeekly: Number(r.sum_of_stated_weekly_totals_bwp),
    chart: Number(r.report_headline_chart_bwp),
    chartValid: r.chart_valid.trim().toLowerCase().startsWith('yes'),
    chartValidText: r.chart_valid.trim(),
    adjusted: Number(r.adjusted_bwp),
    corporate: Number(r.adjusted_corporate_notices_bwp),
    placements: Number(r.adjusted_placements),
  }));

/** Charts basis: report_headline_chart_bwp, null where chart_valid is not "yes". */
export const CHART_TOTALS: ChartTotals = {};
for (const s of SUMMARY) {
  CHART_TOTALS[s.month] ??= { Orange: 0, Mascom: 0, BTC: 0 };
  CHART_TOTALS[s.month][s.brand] = s.chartValid ? s.chart : null;
}

/** Months whose headline charts are invalid, with the reason given in the summary. */
export const INVALID_CHART_MONTHS: Record<string, string> = Object.fromEntries(
  SUMMARY.filter((s) => !s.chartValid).map((s) => [s.month, s.chartValidText.replace(/^no\s*/i, '').replace(/[()]/g, '') || 'invalid']),
);
