import type { ReactNode } from 'react';
import { useData } from '../state/DataContext';
import { BrandSplitBar, CampaignTimeline, GroupByMonth } from '../components/charts';
import { ShareStack } from '../components/ShareStack';
import { AssumptionTag, Card, PageHeader, Tabs } from '../components/ui';
import type { BasisRow } from '../data/bases';

type TabId = 'brand' | 'product' | 'digital' | 'pr';
const TABS: { id: TabId; label: string }[] = [
  { id: 'brand', label: 'Brand' },
  { id: 'product', label: 'Product' },
  { id: 'digital', label: 'Digital' },
  { id: 'pr', label: 'PR' },
];

const BRAND_GROUPS = ['Brand platform', 'Rebrand'];
const NON_PRODUCT = ['Brand platform', 'Rebrand', 'Corporate notice', 'Compliance', 'Community / CSR', 'Sponsorship & events', 'Excluded (vacancy)', 'Excluded (tender notice)'];
const PR_GROUPS = ['Community / CSR', 'Corporate notice', 'Compliance', 'Sponsorship & events'];
const isDigital = (r: BasisRow) => ['Mobile money', 'Network & data', 'Super-app (MaxIt)'].includes(r.product_group) || /\b(app|esim|softphone|live social)\b/i.test(r.product_clean);

function Question({ q, children }: { q: string; children?: ReactNode }) {
  return (
    <div className="mb-6 border-l-4 border-orange pl-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">Standing question</p>
      <p className="mt-1 text-xl font-semibold leading-snug text-ink">{q}</p>
      {children && <div className="mt-2 max-w-3xl text-sm leading-relaxed text-neutral-700">{children}</div>}
    </div>
  );
}

function Actions({ items }: { items: string[] }) {
  return (
    <Card className="mt-6">
      <h3 className="text-base font-semibold text-ink">Suggested actions</h3>
      <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-neutral-800">
        {items.map((i) => <li key={i}>{i}</li>)}
      </ol>
    </Card>
  );
}

export function Managers() {
  const { url, setUrl, scopedRows } = useData();
  const tab = (TABS.find((t) => t.id === url.tab)?.id ?? 'brand') as TabId;

  return (
    <>
      <PageHeader eyebrow="Manager views" title="One view per team, each with its standing question" />
      <Tabs tabs={TABS} value={tab} onChange={(t) => setUrl({ tab: t })} label="Manager views" />
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'brand' && (
          <>
            <Question q="Is Orange visible in print against Mascom and BTC, and how are they positioning their brands?">
              Orange ran a steady brand and product programme until June 2026 and has had no print presence since July. Mascom moved to a full rebrand in October 2026; BTC runs &ldquo;Own Your Mark&rdquo; most weeks.
            </Question>
            <div className="grid gap-6 lg:grid-cols-2">
              <ShareStack annotations={[{ month: '2026-07', label: 'Orange exits print' }, { month: '2026-10', label: 'Mascom rebrand' }]} />
              <BrandSplitBar title="Brand-building spend by campaign" rows={scopedRows} dimension="product_clean" dimensionLabel="Campaign" filter={(r) => BRAND_GROUPS.includes(r.product_group)} />
            </div>
            <div className="mt-6"><CampaignTimeline rows={scopedRows} title="Brand campaigns over time" filter={(r) => BRAND_GROUPS.includes(r.product_group)} /></div>
            <Actions items={[
              'Confirm why Orange stopped print in July 2026 and whether the monitoring missed any bookings; record the answer on the scorecard.',
              'Write a short positioning note on the new Mascom: what changed, what stayed, and where Orange is clearly different.',
              'Decide whether Orange needs a brand presence in the business titles where Own Your Mark and the Mascom rebrand both ran.',
            ]} />
          </>
        )}
        {tab === 'product' && (
          <>
            <Question q="Which competitor products are pushed hardest, and does Orange have a matching answer in market?">
              Mascom concentrates on MyZaka, the MySurf range and business services. BTC mixes home internet, data bundles and a May 2026 business push. Until June, Orange led with Orange 5G, MaxIt and Roaming.
            </Question>
            <div className="grid gap-6 lg:grid-cols-2">
              <BrandSplitBar title="Product and offer spend" rows={scopedRows} dimension="product_clean" dimensionLabel="Product" filter={(r) => !NON_PRODUCT.includes(r.product_group)} />
              <div className="space-y-6">
                <GroupByMonth rows={scopedRows} brand="Orange" />
                <GroupByMonth rows={scopedRows} brand="Mascom" />
                <GroupByMonth rows={scopedRows} brand="BTC" />
              </div>
            </div>
            <AssumptionTag>&ldquo;Product and offer&rdquo; excludes brand platform, rebrand, sponsorship, corporate notices, compliance, community and excluded items. The split is an analyst grouping.</AssumptionTag>
            <Actions items={[
              'For each of MyZaka, MySurf and Mascom Softphone, write a one-page counter: the claim, the Orange offer, the proof point and the channel.',
              'Track how often each competitor product appears per month; treat three or more consecutive weeks as a sustained push that needs a response.',
              'Share Orange product uptake data with this team so print pressure can be compared with results.',
            ]} />
          </>
        )}
        {tab === 'digital' && (
          <>
            <Question q="Which competitor print campaigns promote digital services that Orange should answer online?">
              This dataset holds no digital or social media activity. It shows only print ads that point readers to digital services such as mobile money, data bundles and apps.
            </Question>
            <div className="grid gap-6 lg:grid-cols-2">
              <BrandSplitBar title="Print spend on digital services" rows={scopedRows} dimension="product_clean" dimensionLabel="Service" filter={isDigital} />
              <CampaignTimeline rows={scopedRows} title="Digital-service campaigns over time" filter={isDigital} />
            </div>
            <AssumptionTag>&ldquo;Digital services&rdquo; covers the Mobile money, Network &amp; data and Super-app (MaxIt) groups plus apps, eSIM, Softphone and Live Social. This is an analyst classification.</AssumptionTag>
            <Actions items={[
              'Set up search and social monitoring for MyZaka, MySurf and BTC eSIM so print pushes can be matched to online activity.',
              'Prepare always-on search ads for Orange Money and data bundles to catch demand created by competitor print.',
              'Add paid digital share of voice to the scorecard once a monitoring source is in place.',
            ]} />
          </>
        )}
        {tab === 'pr' && (
          <>
            <Question q="What corporate and community stories are competitors telling, and when?">
              BTC uses print for statutory notices, its AGM and its financial results. Mascom uses it for community walks, KYC compliance and Masika le Ditsala. Orange used it for sponsorships such as the FA Cup and the Phikwe Marathon.
            </Question>
            <div className="grid gap-6 lg:grid-cols-2">
              <BrandSplitBar title="Corporate, community, sponsorship and compliance spend" rows={scopedRows} dimension="product_clean" dimensionLabel="Item" filter={(r) => PR_GROUPS.includes(r.product_group)} />
              <CampaignTimeline rows={scopedRows} title="Corporate, community and sponsorship items over time" filter={(r) => PR_GROUPS.includes(r.product_group)} />
            </div>
            <AssumptionTag>These are paid placements only. Earned coverage and sentiment are not in this dataset.</AssumptionTag>
            <Actions items={[
              'Build a calendar of predictable competitor moments, such as the BTC AGM in September, and plan Orange stories around them.',
              'Brief the newsroom team on Mascom community activity so Orange CSR stories are ready when Batanani Walk returns.',
              'Commission earned media and sentiment monitoring so the PR scorecard has real data.',
            ]} />
          </>
        )}
      </div>
    </>
  );
}
