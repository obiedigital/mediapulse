import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { BASIS_LABEL } from '../data/types';
import { useData } from '../state/DataContext';
import { fmtMonthRange } from '../lib/format';

export type Rag = 'green' | 'amber' | 'red' | 'none';
const RAG_STYLE: Record<Rag, { bg: string; label: string }> = {
  green: { bg: 'bg-[#1E7B34]', label: 'Green' },
  amber: { bg: 'bg-[#C98A00]', label: 'Amber' },
  red: { bg: 'bg-[#C0261B]', label: 'Red' },
  none: { bg: 'bg-neutral-300', label: 'No rating' },
};

export function RagDot({ rag, showLabel = false }: { rag: Rag; showLabel?: boolean }) {
  const s = RAG_STYLE[rag];
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`inline-block h-2.5 w-2.5 rounded-full ${s.bg}`} aria-hidden="true" />
      <span className={showLabel ? 'text-xs text-neutral-600' : 'sr-only'}>RAG: {s.label}</span>
    </span>
  );
}

export type Confidence = 'High' | 'Medium' | 'Low' | 'Cannot judge';
const CONF_STYLE: Record<Confidence, string> = {
  High: 'bg-ink text-white',
  Medium: 'bg-neutral-600 text-white',
  Low: 'border border-neutral-500 text-neutral-800',
  'Cannot judge': 'border border-dashed border-neutral-500 text-neutral-700',
};
export function ConfidenceBadge({ level, label }: { level: Confidence; label?: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${CONF_STYLE[level]}`}>
      {label ? `${label}: ` : ''}
      {level}
    </span>
  );
}

export function AssumptionTag({ children }: { children: ReactNode }) {
  return (
    <p className="mt-2 flex gap-2 text-xs text-neutral-600">
      <span className="shrink-0 rounded-sm bg-neutral-100 px-1.5 py-px font-semibold uppercase tracking-wide text-neutral-700">Assumption</span>
      <span>{children}</span>
    </p>
  );
}

/** Small source line: basis + months, used under every chart and number block. */
export function useSourceText(opts: { basis?: string; months?: string[]; note?: string } = {}) {
  const { basis, selMonths } = useData();
  const b = opts.basis ?? `${BASIS_LABEL[basis]} basis`;
  const m = fmtMonthRange(opts.months ?? selMonths);
  return `Source: ${b} · ${m} · paid print, rate card value${opts.note ? ` · ${opts.note}` : ''}`;
}

export function SourceNote(props: { basis?: string; months?: string[]; note?: string }) {
  const text = useSourceText(props);
  return <p className="mt-3 text-[11px] leading-snug text-neutral-600">{text}</p>;
}

export function PageHeader({ eyebrow, title, intro }: { eyebrow?: string; title: string; intro?: ReactNode }) {
  return (
    <header className="mb-8 max-w-3xl">
      {eyebrow && <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-orange-dark">{eyebrow}</p>}
      <h1 className="text-3xl font-semibold tracking-tight text-ink sm:text-4xl">{title}</h1>
      {intro && <div className="mt-3 text-base leading-relaxed text-neutral-700">{intro}</div>}
    </header>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-lg border border-neutral-200 bg-white p-5 sm:p-6 ${className}`}>{children}</section>;
}

export function SectionTitle({ children, id }: { children: ReactNode; id?: string }) {
  return <h2 id={id} className="mb-4 mt-12 text-lg font-semibold tracking-tight text-ink first:mt-0">{children}</h2>;
}

export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: { id: T; label: string }[]; value: T; onChange: (t: T) => void; label: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    let n = i;
    if (e.key === 'ArrowRight') n = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = tabs.length - 1;
    else return;
    e.preventDefault();
    onChange(tabs[n].id);
    refs.current[n]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="mb-6 flex flex-wrap gap-1 border-b border-neutral-200">
      {tabs.map((t, i) => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            ref={(el) => { refs.current[i] = el; }}
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={active}
            aria-controls={`panel-${t.id}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKey(e, i)}
            className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${active ? 'border-orange text-ink' : 'border-transparent text-neutral-600 hover:text-ink'}`}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

export function SoWhat({ soWhat, nowWhat }: { soWhat: ReactNode; nowWhat: ReactNode }) {
  return (
    <dl className="mt-4 space-y-3 border-t border-neutral-100 pt-4 text-sm">
      <div>
        <dt className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">So what</dt>
        <dd className="mt-1 leading-relaxed text-neutral-800">{soWhat}</dd>
      </div>
      <div>
        <dt className="text-[11px] font-semibold uppercase tracking-wider text-orange-dark">Now what</dt>
        <dd className="mt-1 leading-relaxed text-neutral-800">{nowWhat}</dd>
      </div>
    </dl>
  );
}
