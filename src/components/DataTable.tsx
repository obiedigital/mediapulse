import { useMemo, useState } from 'react';
import type { Column } from '../lib/export';

interface Props<T> {
  rows: T[];
  columns: Column<T>[];
  caption: string;
  searchable?: boolean;
  initialSort?: { key: keyof T & string; dir: 'asc' | 'desc' };
  maxHeight?: number;
  rowKey?: (r: T, i: number) => string | number;
  footer?: React.ReactNode;
}

export function DataTable<T>({ rows, columns, caption, searchable, initialSort, maxHeight, rowKey, footer }: Props<T>) {
  const [sort, setSort] = useState(initialSort ?? null);
  const [q, setQ] = useState('');

  const shown = useMemo(() => {
    let out = rows;
    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      out = out.filter((r) => columns.some((c) => String(r[c.key] ?? '').toLowerCase().includes(needle)));
    }
    if (sort) {
      out = [...out].sort((a, b) => {
        const x = a[sort.key] as unknown, y = b[sort.key] as unknown;
        const cmp = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), 'en', { numeric: true });
        return sort.dir === 'asc' ? cmp : -cmp;
      });
    }
    return out;
  }, [rows, columns, q, sort]);

  const toggle = (key: keyof T & string) =>
    setSort((s) => (s && s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));

  return (
    <div>
      {searchable && (
        <div className="mb-3 flex items-center justify-between gap-3">
          <label className="flex w-full max-w-xs items-center gap-2 text-sm">
            <span className="sr-only">Search {caption}</span>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search"
              className="w-full rounded-md border border-neutral-300 px-3 py-1.5 text-sm placeholder:text-neutral-500"
            />
          </label>
          <span className="text-xs text-neutral-600 tabular" aria-live="polite">{shown.length} of {rows.length} rows</span>
        </div>
      )}
      <div className="overflow-auto rounded-md border border-neutral-200" style={maxHeight ? { maxHeight } : undefined}>
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 z-10 bg-neutral-50">
            <tr>
              {columns.map((c) => {
                const active = sort?.key === c.key;
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                    className={`whitespace-nowrap border-b border-neutral-200 px-3 py-2 font-semibold text-neutral-700 ${c.align === 'right' ? 'text-right' : 'text-left'}`}
                  >
                    <button type="button" onClick={() => toggle(c.key)} className="inline-flex items-center gap-1 hover:text-ink">
                      {c.label}
                      <span aria-hidden="true" className="text-[10px] text-neutral-500">{active ? (sort!.dir === 'asc' ? '▲' : '▼') : '⇅'}</span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={rowKey ? rowKey(r, i) : i} className="border-b border-neutral-100 last:border-0 hover:bg-neutral-50">
                {columns.map((c, ci) => (
                  <td key={c.key} className={`px-3 py-1.5 ${ci === 0 ? "whitespace-nowrap " : ""}${c.align === 'right' ? 'text-right tabular' : 'text-left'}`}>
                    {c.render ? c.render(r) : c.format ? c.format(r[c.key], r) : String(r[c.key] ?? '')}
                  </td>
                ))}
              </tr>
            ))}
            {!shown.length && (
              <tr><td colSpan={columns.length} className="px-3 py-6 text-center text-neutral-600">No rows match.</td></tr>
            )}
          </tbody>
          {footer}
        </table>
      </div>
    </div>
  );
}
