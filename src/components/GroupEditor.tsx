import { useMemo, useState } from 'react';
import { useData } from '../state/DataContext';
import { downloadCsv } from '../lib/export';
import { fmtP } from '../lib/format';

interface Item { product: string; brand: string; source: string; current: string; rows: number; spend: number }

export function GroupEditor() {
  const { rawRows, groupOverrides, setGroupOverride, resetGroupOverrides } = useData();
  const [onlyUnclassified, setOnlyUnclassified] = useState(true);
  const [brand, setBrand] = useState('all');
  const [q, setQ] = useState('');
  const [newGroup, setNewGroup] = useState<Record<string, string>>({});

  const items = useMemo(() => {
    const m = new Map<string, Item>();
    for (const r of rawRows) {
      const it = m.get(r.product_clean) ?? { product: r.product_clean, brand: r.brand_adjusted, source: r.product_group_source, current: '', rows: 0, spend: 0 };
      it.rows += 1;
      it.spend += r.cost;
      m.set(r.product_clean, it);
    }
    return [...m.values()].map((i) => ({ ...i, current: groupOverrides[i.product] ?? i.source })).sort((a, b) => a.brand.localeCompare(b.brand) || b.spend - a.spend);
  }, [rawRows, groupOverrides]);

  const groups = useMemo(() => [...new Set([...items.map((i) => i.source), ...Object.values(groupOverrides)])].sort(), [items, groupOverrides]);
  const shown = items.filter((i) => (!onlyUnclassified || i.source === 'Unclassified' || i.current === 'Unclassified') && (brand === 'all' || i.brand === brand) && (!q || i.product.toLowerCase().includes(q.toLowerCase())));
  const changed = Object.keys(groupOverrides).length;

  return (
    <div className="rounded-lg border border-neutral-200 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-3xl">
          <h2 className="text-base font-semibold text-ink">Product groups</h2>
          <p className="mt-1 text-sm text-neutral-700">Product groups are an analyst mapping, not categories from the reports. Re-group any campaign here; every chart updates at once. Changes are saved in this browser only. Export the mapping as CSV to share it or to have it built into the dataset.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium hover:border-ink" onClick={() => downloadCsv('product-group-mapping', items, [
            { key: 'product', label: 'product_clean' }, { key: 'brand', label: 'brand' }, { key: 'source', label: 'product_group_source' }, { key: 'current', label: 'product_group' }, { key: 'rows', label: 'rows' }, { key: 'spend', label: 'rate_card_bwp' },
          ])}>Export mapping CSV</button>
          <button type="button" disabled={!changed} className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium hover:border-ink disabled:opacity-40" onClick={resetGroupOverrides}>Reset {changed ? `(${changed})` : ''}</button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-4" role="group" aria-label="Mapping filters">
        <label className="inline-flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-[#FF7900]" checked={onlyUnclassified} onChange={(e) => setOnlyUnclassified(e.target.checked)} />
          Unclassified only
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-neutral-700">Brand
          <select className="rounded-md border border-neutral-300 px-2 py-1.5 text-sm" value={brand} onChange={(e) => setBrand(e.target.value)}>
            <option value="all">All</option><option>Orange</option><option>Mascom</option><option>BTC</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-neutral-700">Search
          <input type="search" className="rounded-md border border-neutral-300 px-2 py-1.5 text-sm" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <span className="text-xs text-neutral-600" aria-live="polite">{shown.length} campaigns</span>
      </div>

      <div className="mt-3 max-h-[560px] overflow-auto rounded-md border border-neutral-200">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">Product group mapping</caption>
          <thead className="sticky top-0 bg-neutral-50">
            <tr className="text-left text-neutral-700">
              <th scope="col" className="px-3 py-2 font-semibold">Campaign</th>
              <th scope="col" className="px-3 py-2 font-semibold">Brand</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">Rows</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">Rate card</th>
              <th scope="col" className="px-3 py-2 font-semibold">Source group</th>
              <th scope="col" className="px-3 py-2 font-semibold">Group used</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((i) => (
              <tr key={i.product} className={`border-t border-neutral-100 ${groupOverrides[i.product] ? 'bg-[#FFF4EA]' : ''}`}>
                <th scope="row" className="px-3 py-1.5 text-left font-medium">{i.product}</th>
                <td className="px-3 py-1.5">{i.brand}</td>
                <td className="px-3 py-1.5 text-right tabular">{i.rows}</td>
                <td className="px-3 py-1.5 text-right tabular">{fmtP(i.spend)}</td>
                <td className="px-3 py-1.5 text-neutral-600">{i.source}</td>
                <td className="px-3 py-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Group for ${i.product}`}
                      className="rounded-md border border-neutral-300 px-2 py-1 text-sm"
                      value={i.current}
                      onChange={(e) => setGroupOverride(i.product, e.target.value === i.source ? null : e.target.value)}
                    >
                      {groups.map((g) => <option key={g} value={g}>{g}</option>)}
                    </select>
                    <input
                      aria-label={`New group name for ${i.product}`}
                      placeholder="or new group"
                      className="w-32 rounded-md border border-neutral-300 px-2 py-1 text-sm"
                      value={newGroup[i.product] ?? ''}
                      onChange={(e) => setNewGroup((s) => ({ ...s, [i.product]: e.target.value }))}
                      onKeyDown={(e) => {
                        const v = (newGroup[i.product] ?? '').trim();
                        if (e.key === 'Enter' && v) { setGroupOverride(i.product, v); setNewGroup((s) => ({ ...s, [i.product]: '' })); }
                      }}
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-neutral-600">Type a new group name and press Enter to create it. Highlighted rows differ from the source mapping. Product names are also cleaned for spelling (for example &ldquo;Max it App&rdquo; becomes MaxIt); that clean-up is an analyst assumption.</p>
    </div>
  );
}
