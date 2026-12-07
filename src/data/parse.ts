import Papa from 'papaparse';
import { REQUIRED_COLUMNS, type Placement } from './types';
import { parseReportDate } from './dates';
import { cleanProduct } from './productAliases';

export interface ParseResult {
  rows: Placement[];
  missingColumns: string[];
  extraColumns: string[];
  errors: string[];
}

const yesNo = (v: string | undefined) => (v ?? '').trim().toLowerCase();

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
    const inc = yesNo(r.include_in_adjusted);
    if (inc !== 'yes' && inc !== 'no') errors.push(`Row ${line}: include_in_adjusted must be yes or no.`);
    const corp = yesNo(r.is_corporate);
    if (corp !== 'yes' && corp !== 'no') errors.push(`Row ${line}: is_corporate must be yes or no.`);
    const { date, mismatch } = parseReportDate(r.date_raw ?? '', month);
    const qf = (r.quality_flag ?? '').trim();
    const group = (r.product_group ?? '').trim() || 'Unclassified';
    rows.push({
      id: idOffset + i + 1,
      month,
      week: Number(r.week),
      brand_reported: (r.brand_reported ?? '').trim(),
      brand_adjusted: (r.brand_adjusted ?? '').trim(),
      product_raw: r.product_raw ?? '',
      product_clean: cleanProduct(r.product_raw ?? ''),
      product_group: group,
      product_group_source: group,
      is_corporate: corp === 'yes',
      publication: (r.publication ?? '').trim(),
      date_raw: r.date_raw ?? '',
      size: r.size ?? '',
      cost: Number.isFinite(cost) ? cost : 0,
      quality_flag: qf,
      flag: qf.split(/[\s(]/)[0] ?? '',
      include: inc === 'yes',
      source: (r.source ?? '').trim(),
      date,
      dateMismatch: mismatch,
      origin,
    });
  });
  return { rows, missingColumns, extraColumns, errors };
}
