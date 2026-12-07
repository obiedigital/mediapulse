import type { ReactNode } from 'react';
import { useData } from '../state/DataContext';
import { change, isOYM, productTotal } from '../data/insights';
import { isMaterial } from '../data/bases';
import { BASES, BASIS_LABEL, type Basis, type Brand } from '../data/types';
import { fmtMonth, fmtP, fmtPctSigned } from '../lib/format';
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
        Materiality test (both sources above 25%, same direction): <strong>{material ? 'passes' : 'does not pass'}</strong>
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
  const qualityLink = <a className="underline decoration-orange decoration-2 underline-offset-2" href={hrefFor(url, { page: 'quality' })}>Data quality</a>;

  return (
    <>
      <PageHeader
        eyebrow="Trends and causes"
        title="What moved, why we think it moved, and how sure we are"
        intro={<p>Each card shows the change on all three bases so you can see whether the sources agree. A move counts as material when it exceeds 25% and both report sources agree. These cards use the fixed July to October data and ignore the month filter.</p>}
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
          title="Orange stayed flat at zero"
          badges={[{ level: 'Cannot judge' }]}
          evidence={<>No Orange brand or product placements in four months. The only Orange row is a September vacancy advert ({fmtP(9210)}), which the report&rsquo;s own rule excludes.</>}
          cause="Unknown. The data cannot separate a deliberate choice, a budget shift to other channels and a monitoring gap. Confirm against Orange's own media plan before drawing any conclusion."
        />

        <TrendCard
          title="October market size depends on which figure you read"
          badges={[{ label: 'Artefact', level: 'High' }, { label: 'Real direction', level: 'Low' }]}
          evidence={<>The charts say the market grew 44% from September to October. The tables say it shrank 19%. The two sources disagree on direction, so the move fails the materiality test.</>}
          cause={<>A reporting artefact. The October Mascom chart contains categories missing from the tables (Manifesto {fmtP(50040)}, New Look Same Reason {fmtP(38830)}), the BTC chart adds BTCS6 ({fmtP(37028)}), and the Mascom table copies week 1 into week 2. See {qualityLink}.</>}
        >
          <ChangeTable who="market" from="2026-09" to="2026-10" />
        </TrendCard>
      </div>
      <AssumptionTag>Likely causes are analyst interpretations of creative names and timing. None is confirmed by the advertisers.</AssumptionTag>
      <SourceNote basis="Tables, Charts and Adjusted bases" months={['2026-07', '2026-10']} />
    </>
  );
}
