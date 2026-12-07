import { useData } from '../state/DataContext';
import { BrandSplitBar, CampaignTimeline, GroupByMonth, PlacementsTable } from '../components/charts';
import { AssumptionTag, PageHeader, SectionTitle } from '../components/ui';
import { downloadCsv } from '../lib/export';
import { fmtP } from '../lib/format';

export function Competitors() {
  const { scopedRows, brand } = useData();
  const showBrands = brand === 'all' ? (['Orange', 'Mascom', 'BTC'] as const) : ([brand] as const);
  return (
    <>
      <PageHeader
        eyebrow="Competitor intelligence"
        title="What each operator advertised, where and when"
        intro={<p>Spend by product group, publication and campaign, with Orange shown alongside its competitors up to its exit in July 2026. Use the month picker on each chart to isolate a month, and the brand focus filter at the top to narrow every view.</p>}
      />
      <div className="grid gap-6 lg:grid-cols-2 2xl:grid-cols-3">
        {showBrands.map((b) => <GroupByMonth key={b} rows={scopedRows} brand={b} />)}
      </div>
      <AssumptionTag>Product groups (for example &ldquo;Data &amp; connectivity&rdquo; or &ldquo;Brand platform&rdquo;) are analyst groupings of product names. They are not categories from the reports.</AssumptionTag>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <BrandSplitBar title="Spend by product group" rows={scopedRows} dimension="product_group" dimensionLabel="Product group" />
        <BrandSplitBar title="Spend by publication" rows={scopedRows} dimension="publication" dimensionLabel="Publication" />
      </div>

      <SectionTitle>Campaign timeline</SectionTitle>
      <CampaignTimeline rows={scopedRows} />

      <SectionTitle>All placements</SectionTitle>
      <PlacementsTable rows={scopedRows} />
      <div className="mt-3">
        <button
          type="button"
          className="rounded-md border border-neutral-300 px-3 py-1.5 text-xs font-medium hover:border-ink"
          onClick={() => downloadCsv('placements-current-basis', scopedRows, [
            { key: 'month', label: 'month' }, { key: 'week', label: 'week' }, { key: 'brand', label: 'brand' },
            { key: 'product_clean', label: 'product' }, { key: 'product_group', label: 'group' }, { key: 'publication', label: 'publication' },
            { key: 'date_raw', label: 'date_raw' }, { key: 'size', label: 'size' }, { key: 'cost', label: 'cost_ratecard_bwp' },
            { key: 'quality_flag', label: 'quality_flag' }, { key: 'source', label: 'source' }, { key: 'is_corporate', label: 'is_corporate' },
          ])}
        >
          Export all {scopedRows.length} placements ({fmtP(scopedRows.reduce((s, r) => s + r.cost, 0))}) as CSV
        </button>
      </div>
    </>
  );
}
