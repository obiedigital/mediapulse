import { useId, useRef, useState, type ReactNode } from 'react';
import { downloadCsv, downloadPng, slug, type Column } from '../lib/export';
import { DataTable } from './DataTable';
import { SourceNote } from './ui';

interface Props<T> {
  title: string;
  subtitle?: ReactNode;
  /** Plain-language summary read by screen readers. */
  ariaSummary: string;
  data: T[];
  columns: Column<T>[];
  children: ReactNode;
  source?: { basis?: string; months?: string[]; note?: string };
  footnote?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

const btn = 'rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-800 hover:border-ink hover:text-ink';

export function ChartCard<T>({ title, subtitle, ariaSummary, data, columns, children, source, footnote, actions, className = '' }: Props<T>) {
  const [showData, setShowData] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const file = slug(title);

  return (
    <figure ref={ref} className={`rounded-lg border border-neutral-200 bg-white p-5 sm:p-6 ${className}`} aria-labelledby={`${id}-t`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <figcaption id={`${id}-t`} className="text-base font-semibold tracking-tight text-ink">{title}</figcaption>
          {subtitle && <div className="mt-1 text-sm text-neutral-600">{subtitle}</div>}
        </div>
        <div className="flex flex-wrap items-center gap-2" data-no-export="true" data-no-print="true">
          {actions}
          <button type="button" className={btn} aria-expanded={showData} aria-controls={`${id}-d`} onClick={() => setShowData((s) => !s)}>
            {showData ? 'Hide data' : 'Show data'}
          </button>
          <button type="button" className={btn} onClick={() => downloadCsv(file, data, columns)} aria-label={`Export ${title} as CSV`}>CSV</button>
          <button type="button" className={btn} onClick={() => ref.current && downloadPng(ref.current, file)} aria-label={`Export ${title} as PNG`}>PNG</button>
        </div>
      </div>
      <div role="img" aria-label={ariaSummary}>
        <div aria-hidden="true">{children}</div>
      </div>
      {showData && (
        <div id={`${id}-d`} className="mt-4" data-no-export="true">
          <DataTable rows={data} columns={columns} caption={`Data for ${title}`} maxHeight={320} />
        </div>
      )}
      {footnote && <div className="mt-3 text-xs text-neutral-700">{footnote}</div>}
      <SourceNote {...source} />
    </figure>
  );
}
