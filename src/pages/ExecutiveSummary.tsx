import { useMemo } from 'react';
import { useData } from '../state/DataContext';
import { cumulative, isOYM, monthRows, productTotal } from '../data/insights';
import { totalsByBasis, shareOf } from '../data/bases';
import { ConfidenceBadge } from '../components/ui';
import { BASIS_LABEL, type Brand } from '../data/types';
import { pctChange, MATERIALITY } from '../data/bases';
import { fmtMonth, fmtP, fmtPct, fmtPctSigned } from '../lib/format';
import { AssumptionTag, Card, PageHeader, RagDot, SectionTitle, SoWhat, SourceNote, type Rag } from '../components/ui';
import { hrefFor } from '../state/url';

const JUL_OCT = ['2026-07', '2026-08', '2026-09', '2026-10'];
const BEFORE = ['2025-10', '2025-11', '2025-12', '2026-01', '2026-04', '2026-05'];

function Tile({ label, value, sub, rag, rule }: { label: string; value: string; sub: string; rag: Rag; rule: string }) {
  return (
    <div className="rounded-lg border border-neutral-200 p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-neutral-600">{label}</p>
        <RagDot rag={rag} />
      </div>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-ink tabular">{value}</p>
      <p className="mt-1 text-xs text-neutral-700">{sub}</p>
      <p className="mt-3 border-t border-neutral-100 pt-2 text-[11px] leading-snug text-neutral-600">{rule}</p>
    </div>
  );
}

function competitorRag(s: number | null): Rag {
  if (s === null) return 'none';
  return s > 0.5 ? 'red' : s >= 1 / 3 ? 'amber' : 'green';
}
function orangeRag(s: number | null): Rag {
  if (s === null) return 'none';
  return s < 0.1 ? 'red' : s < 1 / 3 ? 'amber' : 'green';
}

export function ExecutiveSummary() {
  const { rows, chartTotals, months, reported, selMonths, selReported, basis, url, status } = useData();

  const cum = useMemo(() => cumulative(rows, basis, chartTotals, selMonths, reported), [rows, basis, chartTotals, selMonths, reported]);
  const last = selReported[selReported.length - 1] ?? selMonths[selMonths.length - 1];
  const prevIdx = months.indexOf(last) - 1;
  const prev = prevIdx >= 0 ? months[prevIdx] : null;
  const mr = useMemo(() => monthRows(rows, basis, chartTotals, prev ? [prev, last] : [last], reported), [rows, basis, chartTotals, prev, last, reported]);
  const mom = prev ? pctChange(mr[0].total, mr[1].total) : null;
  const lastRow = mr[mr.length - 1];
  const prevNote = prev && status(prev) !== 'reported' ? (status(prev) === 'gap' ? `${fmtMonth(prev)} has no report` : `${fmtMonth(prev)} chart invalid`) : null;

  // Fixed evidence for the narrative (independent of the month filter; follows the treatment toggles).
  const adj = useMemo(() => totalsByBasis(rows, 'adjusted', chartTotals, months, reported), [rows, chartTotals, months, reported]);
  const sh = (m: string, b: Brand) => shareOf(adj[m], b) ?? 0;
  const orangeBefore = BEFORE.map((m) => sh(m, 'Orange'));
  const mascomAfter = ['2026-07', '2026-08', '2026-10'].map((m) => sh(m, 'Mascom'));
  const mascomSpend = months.filter((m) => reported.has(m)).map((m) => ({ m, v: adj[m].Mascom ?? 0 }));
  const mascomUsual = mascomSpend.filter((x) => x.m !== '2025-12');
  const dec = adj['2025-12']?.Mascom ?? 0;
  const oymShare = productTotal(rows, 'tables', JUL_OCT, 'BTC', isOYM) / cumulative(rows, 'tables', chartTotals, JUL_OCT).BTC;
  const rebrandOct = productTotal(rows, 'adjusted', ['2026-10'], 'Mascom', (p) => p.product_group === 'Rebrand');
  const mascomOct = adj['2026-10']?.Mascom ?? 0;
  const allRep = months.filter((m) => reported.has(m));
  const mm = (g: string) => productTotal(rows, 'adjusted', allRep, 'Mascom', (p) => p.product_group === g);
  const mascomAll = cumulative(rows, 'adjusted', chartTotals, allRep, reported).Mascom;
  const k = (v: number) => `P${Math.round(v / 1000)}k`;

  const shareSub = (b: Brand) => {
    const t = lastRow.total;
    const v = lastRow[b];
    return `${fmtMonth(last)}: ${t && v !== null ? fmtPct(v / t) : 'n/a'} · ${fmtP(cum[b])} over the range`;
  };

  return (
    <>
      <PageHeader
        eyebrow="Executive summary"
        title="Orange left print in July 2026, and Mascom and BTC now advertise unopposed"
        intro={<p>Eleven reported months of print press monitoring, October 2025 to October 2026, valued at rate card. February and March 2026 have no report. The tiles follow your filters; the insights use the full period so the message stays stable.</p>}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Tile
          label="Total market spend"
          value={fmtP(cum.total)}
          sub={`${cum.monthsCounted} reported month${cum.monthsCounted === 1 ? '' : 's'}, three brands${cum.invalid.length ? ` · ${cum.invalid.map((m) => fmtMonth(m)).join(', ')} skipped (chart invalid)` : ''}`}
          rag={mom !== null && Math.abs(mom) > MATERIALITY ? 'amber' : 'green'}
          rule="Amber when the latest month moved more than 25% against the month before."
        />
        <Tile label="Mascom share" value={fmtPct(cum.share('Mascom'))} sub={shareSub('Mascom')} rag={competitorRag(cum.share('Mascom'))} rule="Red above 50%, Amber from 33% to 50%, Green below 33%." />
        <Tile label="BTC share" value={fmtPct(cum.share('BTC'))} sub={shareSub('BTC')} rag={competitorRag(cum.share('BTC'))} rule="Red above 50%, Amber from 33% to 50%, Green below 33%." />
        <Tile label="Orange share" value={fmtPct(cum.share('Orange'))} sub={shareSub('Orange')} rag={orangeRag(lastRow.total ? (lastRow.Orange ?? 0) / lastRow.total : cum.share('Orange'))} rule="Rated on the latest month. Red below 10%, Amber from 10% to 33%, Green at 33% or more." />
        <Tile
          label="Month-on-month change"
          value={fmtPctSigned(mom)}
          sub={prevNote ?? (prev ? `Market, ${fmtMonth(prev)} to ${fmtMonth(last)}: ${fmtP(mr[0].total)} to ${fmtP(mr[1].total)}` : 'No earlier month in the data')}
          rag={mom === null ? 'none' : Math.abs(mom) > MATERIALITY ? 'amber' : 'green'}
          rule="Amber when the move is above the 25% materiality threshold. Check both sources agree before acting."
        />
      </div>
      <AssumptionTag>RAG thresholds on these tiles are analyst proposals for discussion. Shares are print, paid share of spend at rate card, never a full share of voice. Shares are cumulative over the selected range; the small text gives the latest month.</AssumptionTag>
      <SourceNote />

      <SectionTitle>Three insights</SectionTitle>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-neutral-500">Insight 1</p>
            <div className="flex flex-wrap gap-1.5"><ConfidenceBadge label="Pattern" level="High" /><ConfidenceBadge label="Reason" level="Cannot judge" /></div>
          </div>
          <h3 className="mt-1 text-lg font-semibold leading-snug text-ink">Orange left print in July 2026</h3>
          <p className="mt-3 text-sm leading-relaxed text-neutral-700">
            Orange held {fmtPct(Math.min(...orangeBefore), 0)} to {fmtPct(Math.max(...orangeBefore), 0)} of print spend from October 2025 to May 2026 (Adjusted basis), {fmtPct(sh('2026-06', 'Orange'), 0)} in June{url.valueAdd ? '' : ' with value-add excluded'}, then 0% from July. Mascom&rsquo;s share rose to {fmtPct(Math.min(...mascomAfter), 0)} to {fmtPct(Math.max(...mascomAfter), 0)} in July, August and October ({fmtPct(sh('2026-09', 'Mascom'), 0)} in September, when BTC surged). Mascom&rsquo;s own spend stayed between {k(Math.min(...mascomUsual.map((x) => x.v)))} and {k(Math.max(...mascomUsual.map((x) => x.v)))} a month throughout, apart from December ({fmtP(dec)}). The share gain came from Orange&rsquo;s exit, not from extra Mascom spend.
          </p>
          <SoWhat
            soWhat="Since July every reader of Botswana's main titles has seen Mascom and BTC each week and Orange not at all, including through Mascom's rebrand."
            nowWhat="Ask Marketing and the media agency why Orange stopped booking print and whether it was a decision. Then choose on purpose: stay out, test a return, or come back."
          />
          <AssumptionTag>The reason for Orange&rsquo;s exit is unknown. The monitoring may also have missed Orange bookings; confirm against the media plan.</AssumptionTag>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-neutral-500">Insight 2</p>
          <h3 className="mt-1 text-lg font-semibold leading-snug text-ink">Mascom relaunched its brand in October</h3>
          <p className="mt-3 text-sm leading-relaxed text-neutral-700">
            &ldquo;New Look, Same Legacy&rdquo;, &ldquo;New Mascom&rdquo; and &ldquo;It starts with You&rdquo; account for {fmtP(rebrandOct)} of Mascom&rsquo;s {fmtP(mascomOct)} adjusted October spend ({fmtPct(rebrandOct / mascomOct)}), across five titles in two weeks.
          </p>
          <SoWhat
            soWhat="A rebrand gives Mascom a fresh reason to be noticed and a platform to restate its value claims over the coming months. Orange had no print presence when it landed."
            nowWhat="Brief the brand team on a measured response: what Orange stands for against the new Mascom, and where it will say so."
          />
        </Card>
        <Card>
          <p className="text-xs font-semibold text-neutral-500">Insight 3</p>
          <h3 className="mt-1 text-lg font-semibold leading-snug text-ink">Competitors push mobile money, data and business services; BTC leans on one brand line</h3>
          <p className="mt-3 text-sm leading-relaxed text-neutral-700">
            Over the eleven reported months Mascom put {fmtP(mm('Mobile money'))} behind mobile money (MyZaka), {fmtP(mm('Network & data'))} behind network and data (the MySurf range) and {fmtP(mm('Enterprise / B2B'))} behind business services (SIP Trunking, Softphone): {fmtPct((mm('Mobile money') + mm('Network & data') + mm('Enterprise / B2B')) / mascomAll)} of its adjusted spend. From July to October about {fmtPct(oymShare, 0)} of BTC&rsquo;s table spend was &ldquo;Own Your Mark&rdquo;.
          </p>
          <SoWhat
            soWhat="Mascom is selling products where Orange competes directly. BTC alternates between its brand line and bursts such as May's business push."
            nowWhat="Ask each product owner for a one-page answer to the matching Mascom product, starting with mobile money and data."
          />
          <AssumptionTag>Product groups are analyst groupings of product names, not categories from the reports.</AssumptionTag>
        </Card>
      </div>

      <SectionTitle>Three risks and opportunities</SectionTitle>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <p className="text-xs font-semibold text-[#A11F16]">Risk</p>
          <h3 className="mt-1 text-lg font-semibold leading-snug text-ink">Competitors own print, and we cannot see other channels</h3>
          <SoWhat
            soWhat="This dataset covers paid print only. If Orange moved its money to radio, outdoor or digital, print alone would make the exit look worse than it is; if it did not, the gap is real."
            nowWhat="Extend monitoring to at least digital and outdoor before the next quarterly review, and add Orange's own media plan."
          />
        </Card>
        <Card>
          <p className="text-xs font-semibold text-[#1E7B34]">Opportunity</p>
          <h3 className="mt-1 text-lg font-semibold leading-snug text-ink">Orange has a print playbook ready to restart</h3>
          <SoWhat
            soWhat="Until June Orange ran a steady programme: MaxIt, Orange 5G, Roaming, Orange Money partnerships and sponsorships, in The Voice, Mmegi, Sunday Standard and Daily News. Titles, sizes and rate-card costs are known."
            nowWhat={<>Use the <a className="underline decoration-orange decoration-2 underline-offset-2" href={hrefFor(url, { page: 'orange' })}>Orange portfolio</a> to cost a return, and test Business Weekly, where both competitors run and Orange never did.</>}
          />
          <AssumptionTag>Opportunity sizing needs Orange outcome data, which is not in this dataset.</AssumptionTag>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-[#A11F16]">Risk</p>
          <h3 className="mt-1 text-lg font-semibold leading-snug text-ink">The monthly reports are incomplete and inconsistent</h3>
          <SoWhat
            soWhat={<>February and March 2026 were never reported, May&rsquo;s headline charts copy April, and October&rsquo;s charts put the market up 44% while the tables put it down 19%.</>}
            nowWhat={<>Use the Adjusted basis for decisions and ask the agency for the missing months and one reconciled total per month. <a className="underline decoration-orange decoration-2 underline-offset-2" href={hrefFor(url, { page: 'quality' })}>See data quality</a>.</>}
          />
        </Card>
      </div>

      <SectionTitle>Three actions</SectionTitle>
      <div className="grid gap-4 lg:grid-cols-3">
        {[
          {
            n: 1, owner: 'Director of Marketing & Product', title: 'Find out why Orange left print',
            so: 'An exit of this size should be a decision with an owner and a reason, and the team needs to know which.',
            now: 'Confirm Orange bookings from July to October with the media agency, record the reason, and agree whether Orange stays out, tests or returns next quarter.',
          },
          {
            n: 2, owner: 'Product managers', title: 'Prepare answers to MyZaka, MySurf and Softphone',
            so: 'These are Mascom’s most advertised products across the whole period and each meets an Orange product head on.',
            now: 'One page per product: Mascom’s claim, Orange’s counter, the channel to use and the date.',
          },
          {
            n: 3, owner: 'Brand and PR managers with the agency', title: 'Fix the monthly report before adding channels',
            so: 'Two months are missing, one month’s charts are copies, and chart totals misread October in both size and direction.',
            now: 'Ask for February and March, one reconciled total per month, duplicate checks and actual spend where known, then add digital and earned media.',
          },
        ].map((a) => (
          <Card key={a.n}>
            <p className="text-xs font-semibold text-neutral-500">Action {a.n} · {a.owner}</p>
            <h3 className="mt-1 text-lg font-semibold leading-snug text-ink">{a.title}</h3>
            <SoWhat soWhat={a.so} nowWhat={a.now} />
          </Card>
        ))}
      </div>
      <SourceNote basis={`Insights use the Adjusted basis unless noted (${BASIS_LABEL.adjusted})`} months={allRep} />
    </>
  );
}
