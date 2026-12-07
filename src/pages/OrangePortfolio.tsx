import { useMemo } from 'react';
import { useData } from '../state/DataContext';
import { BrandSplitBar, CampaignTimeline, GroupByMonth } from '../components/charts';
import { AssumptionTag, Card, PageHeader, SectionTitle, SourceNote } from '../components/ui';
import { basisRows } from '../data/bases';
import { BASIS_LABEL } from '../data/types';
import { fmtMonthRange, fmtP } from '../lib/format';
import { hrefFor } from '../state/url';

export function OrangePortfolio() {
  const { rows, basis, months, reported, url, scopedRows } = useData();
  const period = useMemo(() => months.filter((m) => m <= '2026-06' && reported.has(m)), [months, reported]);
  const br = useMemo(() => basisRows(rows, basis).filter((r) => period.includes(r.month)), [rows, basis, period]);
  const orange = br.filter((r) => r.brand === 'Orange');
  const total = orange.reduce((s, r) => s + r.cost, 0);
  const campaigns = new Set(orange.map((r) => r.product_clean)).size;
  const unclassified = orange.filter((r) => r.product_group === 'Unclassified');
  const unclassifiedNames = [...new Set(unclassified.map((r) => r.product_clean))].sort();
  const bw = (b: string) => br.filter((r) => r.brand === b && r.publication === 'Business Weekly').length;
  const isOrange = (r: { brand: string }) => r.brand === 'Orange';

  return (
    <>
      <PageHeader
        eyebrow="Orange portfolio"
        title="What Orange advertised before it left print"
        intro={<p>Orange&rsquo;s own print placements from October 2025 to June 2026: what it promoted, how it spread the money and where it ran. Use this as the baseline if Orange returns to print.</p>}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['Orange spend', fmtP(total), `${period.length} reported months, ${BASIS_LABEL[basis]} basis`],
          ['Placements', String(orange.length), `${fmtP(orange.length ? total / orange.length : 0)} average rate card`],
          ['Campaigns', String(campaigns), 'distinct product names after spelling clean-up'],
          ['Unclassified', String(unclassified.length), `rows across ${unclassifiedNames.length} campaigns, ${fmtP(unclassified.reduce((s, r) => s + r.cost, 0))}`],
        ].map(([l, v, sub]) => (
          <div key={l} className="rounded-lg border border-neutral-200 p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-neutral-600">{l}</p>
            <p className="mt-3 text-3xl font-semibold tracking-tight text-ink tabular">{v}</p>
            <p className="mt-1 text-xs text-neutral-700">{sub}</p>
          </div>
        ))}
      </div>
      <SourceNote months={period} />

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <BrandSplitBar title="Orange spend by product group" rows={br.filter(isOrange)} dimension="product_group" dimensionLabel="Product group" sourceMonths={period} />
        <BrandSplitBar title="Orange spend by campaign" subtitle="Top 20 campaigns" rows={br.filter(isOrange)} dimension="product_clean" dimensionLabel="Campaign" sourceMonths={period} limit={20} />
      </div>
      <AssumptionTag>Product groups are analyst groupings. MaxIt, Orange 5G and Roaming are product lines; Orange Money partnerships with Access Bank and ABSA sit under Mobile money; FA Cup, Phikwe Marathon and other events sit under Sponsorship &amp; events.</AssumptionTag>

      <SectionTitle>Publication mix</SectionTitle>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <BrandSplitBar
          title="Orange spend by publication"
          rows={br.filter(isOrange)}
          dimension="publication"
          dimensionLabel="Publication"
          sourceMonths={period}
          forceCategories={['Business Weekly']}
          footnote={<>Orange ran in The Voice, Mmegi, Sunday Standard and Daily News, and never in Business Weekly. In the same months Mascom placed {bw('Mascom')} ads and BTC {bw('BTC')} in Business Weekly.</>}
        />
        <Card>
          <h3 className="text-base font-semibold text-ink">Campaigns to classify</h3>
          <p className="mt-2 text-sm leading-relaxed text-neutral-700">These Orange campaigns have no product group in the source data. The Orange team knows what they were; classify them once and every chart updates.</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {unclassifiedNames.map((n) => <li key={n} className="rounded-full border border-neutral-300 px-2.5 py-1 text-xs text-ink">{n}</li>)}
          </ul>
          <a href={hrefFor(url, { page: 'quality', tab: 'groups' })} className="mt-4 inline-block text-sm font-semibold text-ink underline decoration-orange decoration-2 underline-offset-2">Open the product group editor</a>
        </Card>
      </div>

      <SectionTitle>Over time</SectionTitle>
      <GroupByMonth rows={scopedRows} brand="Orange" />
      <div className="mt-6">
        <CampaignTimeline rows={br} title="Orange campaigns, October 2025 to June 2026" filter={isOrange} />
      </div>
      <p className="mt-3 text-xs text-neutral-600">The monthly chart follows the global month filter ({fmtMonthRange(scopedRows.length ? [...new Set(scopedRows.map((r) => r.month))].sort() : period)}); the rest of the page is fixed to October 2025 to June 2026.</p>
    </>
  );
}
