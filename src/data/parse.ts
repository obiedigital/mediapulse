import Papa from 'papaparse';
import { REQUIRED_COLUMNS, type Placement } from './types';
import { parseReportDate } from './dates';

export interface ParseResult {
  rows: Placement[];
  missingColumns: string[];
  extraColumns: string[];
  errors: string[];
}

export function parseCsv(text: string, origin = 'base', idOffset = 0): ParseResult {
  const res = Papa.parse<Record<string, string>>(text.trim(), { header: true, skipEmptyLines: true, transformHeader: (h) => h.trim() });
  const fields = res.meta.fields ?? [];
  const missingColumns = REQUIRED_COLUMNS.filter((c) => !fields.includes(c));
  const extraColumns = fields.filter((f) => !(REQUIRED_COLUMNS as readonly string[]).includes(f));
  const errors: string[] = res.errors.map((e) => `Row ${(e.row ?? 0) + 2}: ${e.message}`);
  if (missingColumns.length) return { rows: [], missingColumns, extraColumns, errors };

  const rows: Placement[] = [];
  res.data.forEach((r, i) => {
    const line = i + 2;
    const cost = Number(String(r.cost_ratecard_bwp).replace(/[,\sP]/g, ''));
    const month = (r.month ?? '').trim();
    if (!/^\d{4}-\d{2}$/.test(month)) errors.push(`Row ${line}: month "${month}" is not in YYYY-MM form.`);
    if (!Number.isFinite(cost)) errors.push(`Row ${line}: cost_ratecard_bwp "${r.cost_ratecard_bwp}" is not a number.`);
    const inc = (r.include_in_adjusted ?? '').trim().toLowerCase();
    if (inc !== 'yes' && inc !== 'no') errors.push(`Row ${line}: include_in_adjusted must be yes or no.`);
    const { date, mismatch } = parseReportDate(r.date_raw ?? '', month);
    rows.push({
      id: idOffset + i + 1,
      month,
      week: Number(r.week),
      brand_reported: (r.brand_reported ?? '').trim(),
      brand_adjusted: (r.brand_adjusted ?? '').trim(),
      product_raw: r.product_raw ?? '',
      product_clean: (r.product_clean ?? '').trim(),
      product_group: (r.product_group ?? '').trim(),
      publication: (r.publication ?? '').trim(),
      date_raw: r.date_raw ?? '',
      size: r.size ?? '',
      cost: Number.isFinite(cost) ? cost : 0,
      quality_flag: (r.quality_flag ?? '').trim(),
      include: inc === 'yes',
      source_slide: r.source_slide ?? '',
      date,
      dateMismatch: mismatch,
      origin,
    });
  });
  return { rows, missingColumns, extraColumns, errors };
}
