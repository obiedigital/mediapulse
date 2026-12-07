export const BRANDS = ['Orange', 'Mascom', 'BTC'] as const;
export type Brand = (typeof BRANDS)[number];

export const BASES = ['adjusted', 'tables', 'charts'] as const;
export type Basis = (typeof BASES)[number];

export const BASIS_LABEL: Record<Basis, string> = {
  adjusted: 'Adjusted',
  tables: 'Tables',
  charts: 'Charts',
};

export const BASIS_DESCRIPTION: Record<Basis, string> = {
  adjusted: 'Rows marked include_in_adjusted = yes, grouped by brand_adjusted (duplicates, copied weeks, vacancies and tender notices removed; misfiled ad moved).',
  tables: 'Sum of every row in the reports’ placement tables, grouped by brand_reported.',
  charts: 'The headline totals printed on the reports’ charts (report_headline_chart_bwp). No row detail. May 2026 is invalid.',
};

export const REQUIRED_COLUMNS = [
  'month', 'week', 'brand_reported', 'brand_adjusted', 'product_raw', 'product_group', 'is_corporate',
  'publication', 'date_raw', 'size', 'cost_ratecard_bwp', 'quality_flag', 'include_in_adjusted', 'source',
] as const;

export interface Placement {
  id: number;
  month: string; // YYYY-MM
  week: number;
  brand_reported: string;
  brand_adjusted: string;
  product_raw: string;
  /** Analyst clean-up of product_raw (spelling and case). */
  product_clean: string;
  /** Effective analyst product group (after any user re-grouping). */
  product_group: string;
  /** Product group as supplied in the CSV. */
  product_group_source: string;
  is_corporate: boolean;
  publication: string;
  date_raw: string;
  size: string;
  cost: number;
  /** Full flag text as supplied, e.g. "date_suspect (scan shows 25 Nov)". */
  quality_flag: string;
  /** Flag keyword only, e.g. "date_suspect". */
  flag: string;
  include: boolean;
  source: string;
  /** ISO date parsed from date_raw, year taken from the month column. */
  date: string | null;
  dateMismatch: boolean;
  /** 'base' for the shipped dataset, otherwise the uploaded file name. */
  origin: string;
}

/** brand -> value, null where there is no figure (no report, or chart invalid). */
export type BrandValues = Record<Brand, number | null>;
export type MonthlyTotals = Record<string, BrandValues>;
/** month -> brand -> chart headline total; null marks an invalid chart. */
export type ChartTotals = Record<string, Record<Brand, number | null>>;

export interface RowOptions {
  /** Treat June 2026 value-add placements as paid. Default true. */
  valueAddPaid: boolean;
  /** Keep corporate notices (is_corporate = yes). Default true. */
  includeCorporate: boolean;
  /** product_clean -> product group overrides from the mapping editor. */
  groupOverrides: Record<string, string>;
}
export const DEFAULT_ROW_OPTIONS: RowOptions = { valueAddPaid: true, includeCorporate: true, groupOverrides: {} };

export type MonthStatus = 'reported' | 'gap' | 'invalid';
export const NO_REPORT = 'No report received';
