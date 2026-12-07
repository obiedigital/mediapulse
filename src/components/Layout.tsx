import type { ReactNode } from 'react';
import { BASES, BASIS_DESCRIPTION, BASIS_LABEL, BRANDS } from '../data/types';
import { useData } from '../state/DataContext';
import { hrefFor, type Page } from '../state/url';
import { fmtMonth } from '../lib/format';

export const NAV: { id: Page; label: string }[] = [
  { id: 'summary', label: 'Executive summary' },
  { id: 'history', label: '11-month view' },
  { id: 'market', label: 'Market share' },
  { id: 'competitors', label: 'Competitors' },
  { id: 'orange', label: 'Orange portfolio' },
  { id: 'ads', label: 'Ads placed' },
  { id: 'trends', label: 'Trends and causes' },
  { id: 'quality', label: 'Data quality' },
  { id: 'managers', label: 'Manager views' },
  { id: 'scorecard', label: 'Proposed scorecard' },
  { id: 'learn', label: 'Learn' },
];

function GlobalFilters() {
  const { url, setUrl, months, selMonths, reported } = useData();
  const sel = 'rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm text-ink';
  return (
    <div className="flex flex-wrap items-end gap-x-6 gap-y-3" role="group" aria-label="Global filters">
      <div className="flex items-end gap-2">
        <label className="flex flex-col gap-1 text-xs font-medium text-neutral-700">
          From
          <select className={sel} value={selMonths[0]} onChange={(e) => setUrl({ from: e.target.value })}>
            {months.map((m) => <option key={m} value={m}>{fmtMonth(m)}{reported.has(m) ? '' : ' (no report)'}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-neutral-700">
          To
          <select className={sel} value={selMonths[selMonths.length - 1]} onChange={(e) => setUrl({ to: e.target.value })}>
            {months.map((m) => <option key={m} value={m}>{fmtMonth(m)}{reported.has(m) ? '' : ' (no report)'}</option>)}
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-1 text-xs font-medium text-neutral-700">
        Brand focus
        <select className={sel} value={url.brand} onChange={(e) => setUrl({ brand: e.target.value as typeof url.brand })}>
          <option value="all">All brands</option>
          {BRANDS.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
      </label>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-xs font-medium text-neutral-700">Basis for totals</legend>
        <div className="inline-flex overflow-hidden rounded-md border border-neutral-300">
          {BASES.map((b) => (
            <label key={b} title={BASIS_DESCRIPTION[b]} className={`cursor-pointer px-3 py-1.5 text-sm has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-orange ${url.basis === b ? 'bg-ink text-white' : 'bg-white text-neutral-800 hover:bg-neutral-50'}`}>
              <input type="radio" name="basis" value={b} checked={url.basis === b} onChange={() => setUrl({ basis: b })} className="sr-only" />
              {BASIS_LABEL[b]}{b === 'adjusted' ? ' (default)' : ''}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1 text-xs font-medium text-neutral-700">Treatment</legend>
        <label className="inline-flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" className="h-4 w-4 accent-[#FF7900]" checked={url.valueAdd} onChange={(e) => setUrl({ valueAdd: e.target.checked })} />
          Treat June value-add as paid
        </label>
        <label className="inline-flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" className="h-4 w-4 accent-[#FF7900]" checked={url.exclCorp} onChange={(e) => setUrl({ exclCorp: e.target.checked })} />
          Exclude corporate notices
        </label>
      </fieldset>
    </div>
  );
}

function ConfidenceBanner() {
  const { url, basis } = useData();
  return (
    <div className="border-y border-neutral-200 bg-neutral-50" role="note" aria-label="Data confidence">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 text-xs text-neutral-800 sm:px-8">
        <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
          <span className="inline-block h-2 w-2 rounded-full bg-[#C98A00]" aria-hidden="true" />
          Data confidence: moderate
        </span>
        <span>Paid print press ads only, valued at published rate card, not actual spend. No reports for February and March 2026; May 2026 headline charts are copies of April. Showing the <strong>{BASIS_LABEL[basis]}</strong> basis{url.valueAdd ? '' : ', June value-add excluded'}{url.exclCorp ? ', corporate notices excluded' : ''}.</span>
        {url.page !== 'quality' && (
          <a href={hrefFor(url, { page: 'quality' })} className="font-semibold text-ink underline decoration-orange decoration-2 underline-offset-2">See data quality</a>
        )}
      </div>
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const { url } = useData();
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-white focus:px-3 focus:py-2">Skip to content</a>
      <header className="bg-black text-white" data-no-print="true">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <a href={hrefFor(url, { page: 'summary' })} className="flex items-center gap-3">
            <span className="inline-block h-8 w-8 bg-orange" aria-hidden="true" />
            <span className="text-lg font-semibold tracking-tight">Orange Botswana <span className="font-normal text-neutral-300">Media Insights</span></span>
          </a>
          <p className="text-xs text-neutral-300">Paid print press, Orange, Mascom and BTC, Oct 2025 to Oct 2026</p>
        </div>
        <nav aria-label="Pages" className="mx-auto max-w-7xl overflow-x-auto px-3 sm:px-6">
          <ul className="flex gap-1">
            {NAV.map((n) => {
              const active = url.page === n.id;
              return (
                <li key={n.id}>
                  <a
                    href={hrefFor(url, { page: n.id })}
                    aria-current={active ? 'page' : undefined}
                    className={`block whitespace-nowrap border-b-2 px-3 py-3 text-sm ${active ? 'border-orange font-semibold text-white' : 'border-transparent text-neutral-300 hover:text-white'}`}
                  >
                    {n.label}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      </header>
      <div className="bg-white" data-no-print="true">
        <div className="mx-auto max-w-7xl px-5 py-4 sm:px-8"><GlobalFilters /></div>
      </div>
      <ConfidenceBanner />
      <main id="main" tabIndex={-1} className="outline-none focus:outline-none focus-visible:outline-none mx-auto w-full max-w-7xl flex-1 px-5 py-10 sm:px-8">{children}</main>
      <footer className="border-t border-neutral-200">
        <div className="mx-auto max-w-7xl px-5 py-6 text-xs leading-relaxed text-neutral-600 sm:px-8">
          <p><strong className="text-neutral-800">What this data is.</strong> Paid print press advertisements for Orange, Mascom and BTC, valued at the publications&rsquo; published rate card, which is not actual spend. There is no earned media, no sentiment, no other channel (radio, TV, outdoor, digital, social) and no Orange outcome data. Share of spend here is share of print, paid spend at rate card, and is never a full share of voice.</p>
        </div>
      </footer>
    </div>
  );
}
