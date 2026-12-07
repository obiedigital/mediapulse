import type { ReactNode } from 'react';
import { useData } from '../state/DataContext';
import { change, isOYM, productTotal } from '../data/insights';
import { isMaterial, marketTotal, shareOf, totalsByBasis } from '../data/bases';
import { BASES, BASIS_LABEL, type Basis, type Brand } from '../data/types';
import { fmtMonth, fmtP, fmtPct, fmtPctSigned } from '../lib/format';
import { AssumptionTag, ConfidenceBadge, PageHeader, SourceNote, type Confidence } from '../components/ui';
import { hrefFor } from '../state/url';

function ChangeTable({ who, from, to }: { who: Brand | 'market'; from: string; to: string }) {
  const { rows, chartTotals } = useData();
  const c = Object.fromEntries(BASES.map((b) => [b, change(rows, b, chartTotals, who, from, to)])) as Record<Basis, ReturnType<typeof change>>;
  const material = isMaterial(c.tables.pct, c.charts.pct);
  return (
    <div className="mt-4">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{who === 'market' ? 'Market' : who} change from {fmtMonth(from)} to {fmtMonth(to)} on each basis</caption>
        <thead>
          <tr className="border-b border-neutral-200 text-xs text-neutral-600">
            <th scope="col" className="py-1.5 text-left font-medium">Basis</th>
            <th scope="col" className="py-1.5 text-right font-medium">{fmtMonth(from)}</th>
            <th scope="col" className="py-1.5 text-right font-medium">{fmtMonth(to)}</th>
            <th scope="col" className="py-1.5 text-right font-medium">Change</th>
          </tr>
        </thead>
        <tbody>
          {BASES.map((b) => (
            <tr key={b} className="border-b border-neutral-100 last:border-0">
              <th scope="row" className="py-1.5 text-left font-normal text-neutral-800">{BASIS_LABEL[b]}</th>
              <td className="py-1.5 text-right tabular">{fmtP(c[b].from)}</td>
              <td className="py-1.5 text-right tabular">{fmtP(c[b].to)}</td>
              <td className="py-1.5 text-right font-semibold tabular">{fmtPctSigned(c[b].pct)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-neutral-700">
        Materiality test (both sources above 25%, same direction): <strong>{c.tables.pct === null || c.charts.pct === null ? 'cannot be tested (a chart figure is missing or invalid)' : material ? 'passes' : 'does not pass'}</strong>
      </p>
    </div>
  );
}

function TrendCard({ title, badges, evidence, cause, children }: { title: string; badges: { label?: string; level: Confidence }[]; evidence: ReactNode; cause: ReactNode; children?: ReactNode }) {
  return (
    <article className="flex flex-col rounded-lg border border-neutral-200 p-5 sm:p-6">
      <div className="flex flex-wrap gap-2">{badges.map((b, i) => <ConfidenceBadge key={i} level={b.level} label={b.label} />)}</div>
      <h2 className="mt-3 text-lg font-semibold leading-snug text-ink">{title}</h2>
      <div className="mt-4 text-sm">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">Evidence</h3>
        <div className="mt-1 leading-relaxed text-neutral-800">{evidence}</div>
      </div>
      {children}
      <div className="mt-4 border-t border-neutral-100 pt-4 text-sm">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-orange-dark">Likely cause</h3>
        <div className="mt-1 leading-relaxed text-neutral-800">{cause}</div>
      </div>
    </article>
  );
}

export function Trends() {
  const { rows, chartTotals, url } = useData();
  const t = (brand: Brand, months: string[], test: Parameters<typeof productTotal>[4]) => productTotal(rows, 'tables', months, brand, test);
  const agm = t('BTC', ['2026-09'], (p) => p.product_clean === 'AGM Notice');
  const oymAug = t('BTC', ['2026-08'], isOYM);
  const oymSep = t('BTC', ['2026-09'], isOYM);
  const oymOct = t('BTC', ['2026-10'], isOYM);
  const oymSepN = rows.filter((r) => r.month === '2026-09' && r.brand_reported === 'BTC' && isOYM(r)).length;
  const rebrandAdj = productTotal(rows, 'adjusted', ['2026-10'], 'Mascom', (p) => p.product_group === 'Rebrand');
  const kycSep = t('Mascom', ['2026-09'], (p) => p.product_clean === 'KYC Update');
  const kycSepN = rows.filter((r) => r.month === '2026-09' && r.product_clean === 'KYC Update').length;
  const kycAug = t('Mascom', ['2026-08'], (p) => p.product_clean === 'KYC Update');
  const octGap = (chartTotals['2026-10']?.Mascom ?? 0) - (change(rows, 'tables', chartTotals, 'Mascom', '2026-09', '2026-10').to ?? 0);
  const { reported } = useData();
  const adj = totalsByBasis(rows, 'adjusted', chartTotals, undefined, reported);
  const sh = (m: string, b: Brand) => shareOf(adj[m], b) ?? 0;
  const before = ['2025-10', '2025-11', '2025-12', '2026-01', '2026-04', '2026-05'].map((m) => sh(m, 'Orange'));
  const oMin = Math.min(...before), oMax = Math.max(...before), oJun = sh('2026-06', 'Orange');
  const inc = rows.filter((r) => r.include);
  const sumOf = (f: (r: (typeof inc)[number]) => boolean) => inc.filter(f).reduce((s2, r) => s2 + r.cost, 0);
  const btcJan = adj['2026-01']?.BTC ?? 0;
  const btcJanN = inc.filter((r) => r.month === '2026-01' && r.brand_adjusted === 'BTC').length;
  const btcJanShare = sh('2026-01', 'BTC');
  const btcMay = adj['2026-05']?.BTC ?? 0;
  const btcMayB2B = sumOf((r) => r.month === '2026-05' && r.brand_adjusted === 'BTC' && r.product_group === 'Enterprise / B2B');
  const bds = sumOf((r) => r.month === '2026-05' && r.product_clean === 'Business Digital Solution');
  const orMay = adj['2026-05']?.Orange ?? 0;
  const orM = (f: (n: string) => boolean) => sumOf((r) => r.month === '2026-05' && r.brand_adjusted === 'Orange' && f(r.product_clean));
  const faCup = orM((n) => n === 'FA Cup'), phikwe = orM((n) => n === 'Phikwe Marathon'), omLimit = orM((n) => n === 'OM Limit Increase');
  const decMkt = marketTotal(adj['2025-12']) ?? 0;
  const decWeeks = new Set(rows.filter((r) => r.month === '2025-12').map((r) => r.week)).size;
  const mw = new Set(inc.filter((r) => r.brand_adjusted === 'Mascom').map((r) => `${r.month}|${r.week}`));
  const mascomWeeks = mw.size;
  const cov = (pub: string) => {
    const n = [...mw].filter((k) => inc.some((r) => r.brand_adjusted === 'Mascom' && `${r.month}|${r.week}` === k && r.publication === pub)).length;
    return `${n}`;
  };
  const qualityLink = <a className="underline decoration-orange decoration-2 underline-offset-2" href={hrefFor(url, { page: 'quality' })}>Data quality</a>;

  return (
    <>
      <PageHeader
        eyebrow="Trends and causes"
        title="What moved, why we think it moved, and how sure we are"
        intro={<p>Each card shows the change on all three bases so you can see whether the sources agree. A move counts as material when it exceeds 25% and both report sources agree. These cards use the full October 2025 to October 2026 data and ignore the month filter; they follow the treatment toggles.</p>}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <TrendCard
          title="BTC surged in September"
          badges={[{ label: 'Drivers', level: 'High' }, { label: 'Why', level: 'Medium' }]}
          evidence={<>Two AGM notices (Business Weekly and Sunday Standard) cost {fmtP(agm)}. &ldquo;Own Your Mark&rdquo; rose from {fmtP(oymAug)} in August to {fmtP(oymSep)} in September across {oymSepN} placements, a burst in every major title.</>}
          cause="The AGM notices are a yearly statutory item, so that part is timing. The Own Your Mark burst looks like a planned brand flight; the data cannot say what prompted it."
        >
          <ChangeTable who="BTC" from="2026-08" to="2026-09" />
        </TrendCard>

        <TrendCard
          title="BTC fell back in October"
          badges={[{ level: 'High' }]}
          evidence={<>No AGM notices in October, and Own Your Mark dropped to {fmtP(oymOct)}. All three bases show a fall of more than 25%.</>}
          cause="A return to BTC's usual level after a one-off September. Smega & Win and Live Social promotions replaced part of the brand spend."
        >
          <ChangeTable who="BTC" from="2026-09" to="2026-10" />
        </TrendCard>

        <TrendCard
          title="Mascom relaunched its brand in October"
          badges={[{ label: 'Cause', level: 'High' }, { label: 'Size', level: 'Low' }]}
          evidence={<>Rebrand creative (&ldquo;New Look, Same Legacy&rdquo;, &ldquo;New Mascom&rdquo;, &ldquo;It starts with You&rdquo;) totals {fmtP(rebrandAdj)} on the Adjusted basis. The chart total for Mascom in October is {fmtP(octGap)} higher than the table total, so the size of the push is uncertain.</>}
          cause={<>The rebrand is the cause; the creative names say so. The size is unreliable because the chart includes categories that never appear in the tables, and week 2 in the table repeats week 1. See {qualityLink}.</>}
        >
          <ChangeTable who="Mascom" from="2026-09" to="2026-10" />
        </TrendCard>

        <TrendCard
          title="Mascom dipped in September and pushed KYC Update"
          badges={[{ level: 'Medium' }]}
          evidence={<>KYC Update ran {kycSepN} times in September for {fmtP(kycSep)}, up from {fmtP(kycAug)} in August. The fall in total spend is below the 25% materiality threshold on every basis.</>}
          cause="Compliance messaging (customer verification) took space that would otherwise carry product ads. Medium confidence: the dip is small and the reason for the KYC push is inferred from the creative."
        >
          <ChangeTable who="Mascom" from="2026-08" to="2026-09" />
        </TrendCard>

        <TrendCard
          title="Orange left print in July 2026"
          badges={[{ label: 'Pattern', level: 'High' }, { label: 'Reason', level: 'Cannot judge' }]}
          evidence={<>Orange held {fmtPct(oMin, 0)} to {fmtPct(oMax, 0)} of print spend from October 2025 to May 2026 and {fmtPct(oJun, 0)} in June. From July to October it has no brand or product placements; the only row is a September vacancy advert ({fmtP(9210)}), excluded by the report&rsquo;s own rule.</>}
          cause="Unknown. The data cannot separate a deliberate choice, a budget shift to other channels and a monitoring gap. Ask Marketing and the media agency before drawing any conclusion."
        >
          <ChangeTable who="Orange" from="2026-06" to="2026-07" />
        </TrendCard>

        <TrendCard
          title="October market size depends on which figure you read"
          badges={[{ label: 'Artefact', level: 'High' }, { label: 'Real direction', level: 'Low' }]}
          evidence={<>The charts say the market grew 44% from September to October. The tables say it shrank 19%. The two sources disagree on direction, so the move fails the materiality test.</>}
          cause={<>A reporting artefact. The October Mascom chart contains categories missing from the tables (Manifesto {fmtP(50040)}, New Look Same Reason {fmtP(38830)}), the BTC chart adds BTCS6 ({fmtP(37028)}), and the Mascom table copies week 1 into week 2. See {qualityLink}.</>}
        >
          <ChangeTable who="market" from="2026-09" to="2026-10" />
        </TrendCard>

        <TrendCard
          title="BTC went quiet in January 2026"
          badges={[{ level: 'High' }]}
          evidence={<>BTC spent {fmtP(btcJan)} in January across {btcJanN} placements, a {fmtPct(btcJanShare, 0)} share. All three bases agree.</>}
          cause="A pause after the festive period; BTC returned at a lower level in April before its May push."
        >
          <ChangeTable who="BTC" from="2025-12" to="2026-01" />
        </TrendCard>

        <TrendCard
          title="BTC pushed business services in May 2026"
          badges={[{ label: 'Drivers', level: 'High' }, { label: 'Why', level: 'Medium' }]}
          evidence={<>BTC&rsquo;s adjusted May total was {fmtP(btcMay)}, of which {fmtP(btcMayB2B)} was Enterprise / B2B: &ldquo;Business Digital Solution&rdquo; ({fmtP(bds)}), &ldquo;BTC Business&rdquo;, &ldquo;BTC Drives Growth&rdquo; and BTC Starlink. May&rsquo;s headline charts are copies of April, so only the tables can be used.</>}
          cause="A planned business campaign; the creative names make the drivers clear. Why BTC chose May is not in the data."
        >
          <ChangeTable who="BTC" from="2026-04" to="2026-05" />
        </TrendCard>

        <TrendCard
          title="Orange peaked in May 2026"
          badges={[{ level: 'High' }]}
          evidence={<>Orange spent {fmtP(orMay)} in May, its highest month: FA Cup ({fmtP(faCup)}), the Phikwe Marathon ({fmtP(phikwe)}), the Orange Money limit increase ({fmtP(omLimit)}) and Orange 5G.</>}
          cause="Sponsorship season (FA Cup and the marathon) on top of a mobile money offer. Two months later Orange had left print."
        >
          <ChangeTable who="Orange" from="2026-04" to="2026-05" />
        </TrendCard>

        <TrendCard
          title="The market dipped in December 2025"
          badges={[{ level: 'Medium' }]}
          evidence={<>The market fell to {fmtP(decMkt)} in December on the Adjusted basis. The December report covers only {decWeeks} weeks, against four or five in other months.</>}
          cause="The holiday period and a shorter report. Medium confidence: part of the dip is fewer weeks reported rather than less advertising."
        >
          <ChangeTable who="market" from="2025-11" to="2025-12" />
        </TrendCard>

        <TrendCard
          title="Mascom keeps a steady weekly rhythm"
          badges={[{ level: 'High' }]}
          evidence={<>Across all eleven reported months Mascom appeared in Mmegi in {cov('Mmegi')}, The Voice in {cov('The Voice')} and Sunday Standard in {cov('Sunday Standard')} of the {mascomWeeks} weeks it advertised.</>}
          cause="A standing weekly booking in the three titles, with campaigns rotated through the same slots. It makes Mascom's presence predictable and hard to displace."
        />
      </div>
      <AssumptionTag>Likely causes are analyst interpretations of creative names and timing. None is confirmed by the advertisers.</AssumptionTag>
      <SourceNote basis="Tables, Charts and Adjusted bases" months={['2025-10', '2026-10']} />
    </>
  );
}
