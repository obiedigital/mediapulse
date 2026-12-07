import { toPng } from 'html-to-image';

export interface Column<T> {
  key: keyof T & string;
  label: string;
  format?: (v: T[keyof T], row: T) => string;
  align?: 'left' | 'right';
  /** On-screen cell content; CSV export still uses format or the raw value. */
  render?: (row: T) => import('react').ReactNode;
}

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv<T>(rows: T[], columns: Column<T>[]): string {
  const head = columns.map((c) => csvCell(c.label)).join(',');
  const body = rows.map((r) => columns.map((c) => csvCell(r[c.key])).join(','));
  return [head, ...body].join('\n');
}

function trigger(href: string, filename: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function downloadCsv<T>(filename: string, rows: T[], columns: Column<T>[]) {
  const blob = new Blob([toCsv(rows, columns)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  trigger(url, filename.endsWith('.csv') ? filename : `${filename}.csv`);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadPng(node: HTMLElement, filename: string) {
  const dataUrl = await toPng(node, { backgroundColor: '#ffffff', pixelRatio: 2, filter: (n) => !(n instanceof HTMLElement && n.dataset.noExport === 'true') });
  trigger(dataUrl, filename.endsWith('.png') ? filename : `${filename}.png`);
}

export function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
