import type { ChartTotals } from './types';

/**
 * Headline chart totals as printed on each monthly report's brand chart.
 * Hard-coded from the brief and checked against the chart data in the four
 * source decks. They differ from the sum of the reports' placement tables.
 */
export const CHART_TOTALS: ChartTotals = {
  '2026-07': { Mascom: 147039.54, BTC: 93610, Orange: 0 },
  '2026-08': { Mascom: 152259.2, BTC: 86780, Orange: 0 },
  '2026-09': { Mascom: 120374.56, BTC: 194750.92, Orange: 9210 },
  '2026-10': { Mascom: 347898.2, BTC: 118287.92, Orange: 0 },
};
