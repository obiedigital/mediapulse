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
  adjusted: 'Rows marked include_in_adjusted = yes, grouped by brand_adjusted (duplicates, the copied week and the vacancy ad removed; misfiled ad moved to Mascom).',
  tables: 'Sum of every row in the reports’ placement tables, grouped by brand_reported.',
  charts: 'The headline totals printed on the reports’ charts. These have no row detail.',
};

export const REQUIRED_COLUMNS = [
  'month', 'week', 'brand_reported', 'brand_adjusted', 'product_raw', 'product_clean',
  'product_group', 'publication', 'date_raw', 'size', 'cost_ratecard_bwp',
  'quality_flag', 'include_in_adjusted', 'source_slide',
] as const;

export interface Placement {
  id: number;
  month: string; // YYYY-MM
  week: number;
  brand_reported: string;
  brand_adjusted: string;
  product_raw: string;
  product_clean: string;
  product_group: string;
  publication: string;
  date_raw: string;
  size: string;
  cost: number;
  quality_flag: string;
  include: boolean;
  source_slide: string;
  /** ISO date parsed from date_raw, year taken from the month column. */
  date: string | null;
  /** true when date_raw states a year or month that differs from the month column. */
  dateMismatch: boolean;
  /** 'base' for the shipped dataset, otherwise the uploaded file name. */
  origin: string;
}

/** brand -> value, null where a basis has no figure for that month. */
export type BrandValues = Record<Brand, number | null>;
/** month -> brand values */
export type MonthlyTotals = Record<string, BrandValues>;
/** month -> brand -> chart headline total */
export type ChartTotals = Record<string, Record<Brand, number>>;
