import { useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '../state/DataContext';
import { ADS, AD_MONTHS, creativesByPlacement, matchAds, type MatchedAd } from '../data/ads';
import { BRANDS } from '../data/types';
import { BRAND_COLOR } from '../lib/colors';
import { fmtDate, fmtMonth, fmtMonthRange, fmtP } from '../lib/format';
import { downloadCsv, type Column } from '../lib/export';
import { DataTable } from '../components/DataTable';
import { AssumptionTag, Card, PageHeader, SectionTitle } from '../components/ui';
import type { Placement } from '../data/types';

const sel = 'rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm';

function BrandChip({ brand }: { brand: string }) {
  const c = BRAND_COLOR[brand as keyof typeof BRAND_COLOR] ?? '#666';
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
      <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />
      {brand}
    </span>
  );
}

function adTitle(a: MatchedAd) {
  if (!a.products.length) return 'Product not named in the tables';
  return a.products.length > 2 ? `${a.products.slice(0, 2).join(', ')} and ${a.products.length - 2} more` : a.products.join(', ');
}

function CaptionList({ ad }: { ad: MatchedAd }) {
  if (!ad.lines.length) return <p className="text-xs text-neutral-600">No caption under this picture in the report.</p>;
  return (
    <ul className="space-y-1.5 text-xs">
      {ad.lines.map((l, i) => (
        <li key={i} className="flex gap-2">
          <span aria-hidden className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${l.matches.length ? 'bg-ink' : 'border border-neutral-500'}`} />
          <span>
            <span className="text-ink">{l.raw}</span>
            {l.matches.length ? (
              <span className="block text-neutral-600">
                {l.matches.map((p) => `${p.product_clean} · ${p.size} · ${fmtP(p.cost, 2)}${p.flag ? ` · ${p.flag.replace(/_/g, ' ')}` : ''}`).join('; ')}
              </span>
            ) : (
              <span className="block text-neutral-600">No matching line in the report’s tables</span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

function AdDialog({ ad, list, onClose, onMove }: { ad: MatchedAd | null; list: MatchedAd[]; onClose: () => void; onMove: (id: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (ad && !d.open) d.showModal();
    if (!ad && d.open) d.close();
  }, [ad]);
  const idx = ad ? list.findIndex((a) => a.id === ad.id) : -1;
  const prev = idx > 0 ? list[idx - 1] : null;
  const next = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null;
  const btn = 'rounded-md border border-neutral-300 px-3 py-1.5 text-sm font-medium hover:border-ink disabled:opacity-40';
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' && prev) onMove(prev.id);
        if (e.key === 'ArrowRight' && next) onMove(next.id);
      }}
      aria-labelledby="ad-dialog-title"
      className="m-auto max-h-[92vh] w-[min(1100px,94vw)] rounded-lg p-0 backdrop:bg-black/60"
    >
      {ad && (
        <div className="flex max-h-[92vh] flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-neutral-200 px-5 py-3">
            <div>
              <BrandChip brand={ad.brand} />
              <h2 id="ad-dialog-title" className="mt-1 text-lg font-semibold text-ink">{adTitle(ad)}</h2>
              <p className="text-xs text-neutral-600">{fmtMonth(ad.month)} report · slide {ad.slide}{ad.value ? ` · matched placements ${fmtP(ad.value, 2)}` : ''}</p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button type="button" className={btn} disabled={!prev} onClick={() => prev && onMove(prev.id)} aria-label="Previous ad">←</button>
              <button type="button" className={btn} disabled={!next} onClick={() => next && onMove(next.id)} aria-label="Next ad">→</button>
              <button type="button" className={btn} onClick={onClose}>Close</button>
            </div>
          </div>
          <div className="grid min-h-0 flex-1 gap-5 overflow-auto p-5 md:grid-cols-[minmax(0,1fr)_280px]">
            <div className="flex items-start justify-center bg-neutral-50">
              <img src={`./${ad.file}`} alt={`${ad.brand} press ad: ${adTitle(ad)}, as pictured in the ${fmtMonth(ad.month)} report`} className="max-h-[75vh] w-auto max-w-full object-contain" />
            </div>
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-700">Insertions as captioned</h3>
              <CaptionList ad={ad} />
              <a className="mt-4 inline-block text-xs font-medium text-orange-dark underline" href={`./${ad.file}`} target="_blank" rel="noreferrer">Open image in a new tab</a>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}

export function AdGallery() {
  const { rawRows, selMonths, brand: focus, url, setUrl } = useData();
  const [brand, setBrand] = useState('all');
  const [month, setMonth] = useState('all');
  const [q, setQ] = useState('');
  const effBrand = focus !== 'all' ? focus : brand;

  const matched = useMemo(() => matchAds(ADS, rawRows), [rawRows]);
  const inRange = AD_MONTHS.filter((m) => selMonths.includes(m));
  const shown = matched.filter((a) =>
    inRange.includes(a.month) && (month === 'all' || a.month === month) && (effBrand === 'all' || a.brand === effBrand) &&
    (!q.trim() || [a.brand, ...a.products, ...a.caption].join(' ').toLowerCase().includes(q.trim().toLowerCase())),
  );
  const open = url.tab ? matched.find((a) => a.id === url.tab) ?? null : null;

  const byPlacement = useMemo(() => creativesByPlacement(matched), [matched]);
  const scopeRows = rawRows.filter((r) => inRange.includes(r.month) && (month === 'all' || r.month === month) && (effBrand === 'all' || r.brand_reported === effBrand) && r.include);
  const linked = scopeRows.filter((r) => byPlacement.has(r.id));
  const unlinked = scopeRows.filter((r) => !byPlacement.has(r.id));
  const unmatchedLines = shown.reduce((s, a) => s + a.lines.filter((l) => !l.matches.length).length, 0);

  const cols: Column<Placement>[] = [
    { key: 'date', label: 'Date', format: (v, r) => (v ? fmtDate(v as string) : r.date_raw) },
    { key: 'brand_reported', label: 'Brand' },
    { key: 'product_clean', label: 'Product' },
    { key: 'publication', label: 'Publication' },
    { key: 'size', label: 'Size' },
    { key: 'cost', label: 'Rate card', align: 'right', format: (v) => fmtP(v as number, 2) },
    { key: 'source', label: 'Source' },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Creative gallery"
        title="The ads behind the numbers"
        intro={<p>Every press ad pictured in the monthly reports, with the insertions captioned under it and the matching lines from the placement tables. Select an ad to see it full size.</p>}
      />

      <Card className="mb-6 border-l-4 border-l-[#FF7900]">
        <p className="text-sm text-neutral-800">
          Pictures exist for <strong>July to October 2026</strong> only, the four months supplied as PowerPoint reports. October 2025 to June 2026 came as PDF reports, which were not supplied, so those months have placements but no pictures.
          Orange placed no paid press ads from July to October 2026; its one September line, a vacancy notice, is excluded by the report rule and not pictured.
        </p>
      </Card>

      {inRange.length === 0 ? (
        <Card>
          <p className="text-sm text-neutral-800">The selected months ({fmtMonthRange(selMonths)}) have no pictured ads. Set the month range to include July to October 2026.</p>
          <button type="button" className="mt-3 rounded-md bg-ink px-3 py-1.5 text-sm font-medium text-white" onClick={() => setUrl({ from: '2026-07', to: '2026-10' })}>Show July to October 2026</button>
        </Card>
      ) : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-3">
            <Card><p className="text-xs font-medium text-neutral-600">Ads shown</p><p className="mt-1 text-2xl font-semibold tabular text-ink">{shown.length}</p><p className="text-xs text-neutral-600">of {matched.filter((a) => inRange.includes(a.month)).length} pictured in {fmtMonthRange(inRange)}</p></Card>
            <Card><p className="text-xs font-medium text-neutral-600">Placements with a pictured ad</p><p className="mt-1 text-2xl font-semibold tabular text-ink">{linked.length} of {scopeRows.length}</p><p className="text-xs text-neutral-600">{fmtP(linked.reduce((s, r) => s + r.cost, 0))} of {fmtP(scopeRows.reduce((s, r) => s + r.cost, 0))} adjusted rate card value</p></Card>
            <Card><p className="text-xs font-medium text-neutral-600">Caption lines with no table line</p><p className="mt-1 text-2xl font-semibold tabular text-ink">{unmatchedLines}</p><p className="text-xs text-neutral-600">Captions and tables disagree on date or publication</p></Card>
          </div>

          <div className="mb-4 flex flex-wrap items-end gap-3" role="group" aria-label="Ad filters">
            <label className="flex flex-col gap-1 text-xs font-medium text-neutral-700">Month
              <select className={sel} value={month} onChange={(e) => setMonth(e.target.value)}>
                <option value="all">All selected</option>
                {inRange.map((m) => <option key={m} value={m}>{fmtMonth(m)}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-neutral-700">Brand
              <select className={sel} value={effBrand} onChange={(e) => setBrand(e.target.value)} disabled={focus !== 'all'}>
                <option value="all">All</option>
                {BRANDS.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-neutral-700">Search
              <input type="search" className={sel} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Product or publication" />
            </label>
            <p className="ml-auto text-sm text-neutral-800" aria-live="polite">{shown.length} ads</p>
          </div>

          {shown.length === 0 ? (
            <Card><p className="text-sm text-neutral-800">No pictured ads match these filters.</p></Card>
          ) : (
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {shown.map((a) => (
                <li key={a.id} className="flex flex-col overflow-hidden rounded-lg border border-neutral-200 bg-white">
                  <button type="button" onClick={() => setUrl({ tab: a.id })} className="group flex h-56 items-center justify-center bg-neutral-50 p-3" aria-label={`View ${a.brand} ad full size: ${adTitle(a)}`}>
                    <img src={`./${a.file}`} alt="" loading="lazy" width={a.width} height={a.height} className="max-h-full max-w-full object-contain transition group-hover:scale-[1.02]" />
                  </button>
                  <div className="flex flex-1 flex-col gap-2 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <BrandChip brand={a.brand} />
                      <span className="text-[11px] text-neutral-600">{fmtMonth(a.month)} · slide {a.slide}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-ink">{adTitle(a)}</h3>
                    <CaptionList ad={a} />
                    {a.value > 0 && <p className="mt-auto pt-2 text-xs font-medium tabular text-ink">Matched placements: {fmtP(a.value, 2)}</p>}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <AssumptionTag>Each picture is linked to placement rows by brand, month, publication and date as captioned in the report. Captions sometimes list a date or publication that the tables do not, and one picture can cover several insertions, so the link is a guide rather than a record.</AssumptionTag>

          <SectionTitle>Placements with no pictured ad</SectionTitle>
          <p className="-mt-2 mb-3 text-sm text-neutral-700">Adjusted placements in the selected months that no caption names. The report may picture the ad under a different date, or not at all.</p>
          <DataTable rows={unlinked} columns={cols} caption="Placements with no pictured ad" searchable maxHeight={420} rowKey={(r) => r.id} initialSort={{ key: 'date', dir: 'asc' }} />
          <div className="mt-3">
            <button
              type="button"
              className="rounded-md border border-neutral-300 px-3 py-1.5 text-xs font-medium hover:border-ink"
              onClick={() => downloadCsv('ad-gallery-index', shown.flatMap((a) => (a.lines.length ? a.lines : [{ raw: '', matches: [] as Placement[] }]).map((l) => ({
                ad: a.id, brand: a.brand, month: a.month, source: a.source, image: a.file, caption_line: l.raw,
                matched_products: l.matches.map((p) => p.product_clean).join('; '), matched_cost_bwp: l.matches.reduce((s, p) => s + p.cost, 0),
              }))), [
                { key: 'ad', label: 'ad' }, { key: 'brand', label: 'brand' }, { key: 'month', label: 'month' }, { key: 'source', label: 'source' },
                { key: 'image', label: 'image' }, { key: 'caption_line', label: 'caption_line' }, { key: 'matched_products', label: 'matched_products' }, { key: 'matched_cost_bwp', label: 'matched_cost_bwp' },
              ])}
            >Download ad index (CSV)</button>
          </div>
          <p className="mt-3 text-[11px] leading-snug text-neutral-600">Source: “Print Overview” slides, Orange media reports, {fmtMonthRange(inRange)} · placement tables · paid print, rate card value</p>
        </>
      )}
      <AdDialog ad={open} list={shown.length ? shown : matched} onClose={() => setUrl({ tab: null })} onMove={(id) => setUrl({ tab: id })} />
    </>
  );
}
