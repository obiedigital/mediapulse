import { useMemo } from 'react';
import { useData } from '../state/DataContext';
import { cumulative, isOYM, monthRows, productTotal } from '../data/insights';
import { BASIS_LABEL, type Brand } from '../data/types';
import { pctChange, MATERIALITY } from '../data/bases';
import { fmtMonth, fmtP, fmtPct, fmtPctSigned } from '../lib/format';
import { AssumptionTag, Card, PageHeader, RagDot, SectionTitle, SoWhat, SourceNote, type Rag } from '../components/ui';
import { hrefFor } from '../state/url';

const ALL = ['2026-07', '2026-08', '2026-09', '2026-10'];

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
  const { rows, chartTotals, months, selMonths, basis, url } = useData();

  const cum = useMemo(() => cumulative(rows, basis, chartTotals, selMonths), [rows, basis, chartTotals, selMonths]);
  const last = selMonths[selMonths.length - 1];
  const prevIdx = months.indexOf(last) - 1;
  const prev = prevIdx >= 0 ? months[prevIdx] : null;
  const mr = useMemo(() => monthRows(rows, basis, chartTotals, prev ? [prev, last] : [last]), [rows, basis, chartTotals, prev, last]);
  const mom = prev ? pctChange(mr[0].total, mr[1].total) : null;
  const lastRow = mr[mr.length - 1];

  // Fixed four-month evidence for the narrative (independent of filters).
  const share4 = (b: 'tables' | 'adjusted' | 'charts') => cumulative(rows, b, chartTotals, ALL).share('Mascom') ?? 0;
  const shares = [share4('tables'), share4('adjusted'), share4('charts')];
  const oymShare = productTotal(rows, 'tables', ALL, 'BTC', isOYM) / cumulative(rows, 'tables', chartTotals, ALL).BTC;
  const rebrandOct = productTotal(rows, 'adjusted', ['2026-10'], 'Mascom', (p) => p.product_group === 'Rebrand');
  const mascomOct = cumulative(rows, 'adjusted', chartTotals, ['2026-10']).Mascom;
  const mm = (g: string) => productTotal(rows, 'adjusted', ALL, 'Mascom', (p) => p.product_group === g);
  const mascomAll = cumulative(rows, 'adjusted', chartTotals, ALL).Mascom;

  const tileShare = (b: Brand) => cum.share(b);
  const shareSub = (b: Brand) => {
    const t = lastRow.total;
    const v = lastRow[b];
    return `${fmtMonth(last)}: ${t && v !== null ? fmtPct(v / t) : 'n/a'} · ${fmtP(cum[b])} over the range`;
  };

  return (
    <>
      <PageHeader
        eyebrow="Executive summary"
        title="Orange is silent in paid print while Mascom and BTC advertise every week"
        intro={<p>Four months of print press monitoring, July to October 2026, valued at rate card. The tiles follow your filters. The insights below use the full four months so the message stays stable.</p>}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Tile
          label="Total market spend"
          value={fmtP(cum.total)}
          sub={`${selMonths.length} month${selMonths.length > 1 ? 's' : ''}, three brands${cum.incomplete ? ' · some months have no chart total' : ''}`}
          rag={mom !== null && Math.abs(mom) > MATERIALITY ? 'amber' : 'green'}
          rule="Amber when the latest month moved more than 25% against the month before."
        />
        <Tile label="Mascom share" value={fmtPct(tileShare('Mascom'))} sub={shareSub('Mascom')} rag={competitorRag(tileShare('Mascom'))} rule="Red above 50%, Amber from 33% to 50%, Green below 33%." />
        <Tile label="BTC share" value={fmtPct(tileShare('BTC'))} sub={shareSub('BTC')} rag={competitorRag(tileShare('BTC'))} rule="Red above 50%, Amber from 33% to 50%, Green below 33%." />
        <Tile label="Orange share" value={fmtPct(tileShare('Orange'))} sub={shareSub('Orange')} rag={orangeRag(tileShare('Orange'))} rule="Red below 10%, Amber from 10% to 33%, Green at 33% or more." />
        <Tile
          label="Month-on-month change"
          value={fmtPctSigned(mom)}
          sub={prev ? `Market, ${fmtMonth(prev)} to ${fmtMonth(last)}: ${fmtP(mr[0].total)} to ${fmtP(mr[1].total)}` : 'No earlier month in the data'}
          rag={mom === null ? 'none' : Math.abs(mom) > MATERIALITY ? 'amber' : 'green'}
          rule="Amber when the move is above the 25% materiality threshold. Check both sources agree before acting."
        />
      </div>
      <AssumptionTag>RAG thresholds on these tiles are analyst proposals for discussion. Shares are print, paid share of spend at rate card, never a full share of voice. Shares are cumulative over the selected range; the small text gives the latest month.</AssumptionTag>
      <SourceNote />

      <SectionTitle>Three insights</SectionTitle>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <p className="text-xs font-semibold text-neutral-500">Insight 1</p>
          <h3 className="mt-1 text-lg font-semibold leading-snug text-ink">Orange is absent from print, and Mascom holds 56 to 60% of spend</h3>
          <p className="mt-3 text-sm leading-relaxed text-neutral-700">
            Orange&rsquo;s only placement in four months is a September vacancy advert ({fmtP(9210)}), which the report&rsquo;s own rule excludes. Mascom&rsquo;s four-month share of print, paid spend is {fmtPct(shares[0])} on the tables, {fmtPct(shares[1])} adjusted and {fmtPct(shares[2])} on the charts.
          </p>
          <SoWhat
            soWhat="Readers of Botswana's main titles see Mascom and BTC every week and Orange not at all. Whether that matters depends on what Orange is doing in other channels, which this data cannot show."
            nowWhat="Confirm with the media buyer whether Orange booked any print the monitoring missed, then decide on purpose whether print is a channel Orange is content to leave to competitors."
          />
          <AssumptionTag>Orange&rsquo;s absence is unconfirmed. The monitoring may not capture every Orange booking.</AssumptionTag>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-neutral-500">Insight 2</p>
          <h3 className="mt-1 text-lg font-semibold leading-snug text-ink">Mascom relaunched its brand in October</h3>
          <p className="mt-3 text-sm leading-relaxed text-neutral-700">
            &ldquo;New Look, Same Legacy&rdquo;, &ldquo;New Mascom&rdquo; and &ldquo;It starts with You&rdquo; account for {fmtP(rebrandOct)} of Mascom&rsquo;s {fmtP(mascomOct)} adjusted October spend ({fmtPct(rebrandOct / mascomOct)}), across five titles in two weeks.
          </p>
          <SoWhat
            soWhat="A rebrand gives Mascom a fresh reason to be noticed and a platform to restate its value claims over the coming months."
            nowWhat="Brief the brand team on a measured response: what Orange stands for against the new Mascom, and where it will say so."
          />
        </Card>
        <Card>
          <p className="text-xs font-semibold text-neutral-500">Insight 3</p>
          <h3 className="mt-1 text-lg font-semibold leading-snug text-ink">Competitors push mobile money, data and business services; BTC leans on one brand line</h3>
          <p className="mt-3 text-sm leading-relaxed text-neutral-700">
            Over four months Mascom put {fmtP(mm('Mobile money'))} behind MyZaka, {fmtP(mm('Data & connectivity'))} behind the MySurf range and related data offers, and {fmtP(mm('Enterprise / B2B'))} behind SIP Trunking and Softphone ({fmtPct((mm('Mobile money') + mm('Data & connectivity') + mm('Enterprise / B2B')) / mascomAll)} of its adjusted spend). About {fmtPct(oymShare, 0)} of BTC&rsquo;s table spend is &ldquo;Own Your Mark&rdquo;.
          </p>
          <SoWhat
            soWhat="Mascom is selling products where Orange competes directly. BTC is spending on reputation more than on offers."
            nowWhat="Ask each product owner for a one-page answer to the matching Mascom product, starting with mobile money and data."
          />
          <AssumptionTag>Product groups are analyst groupings of product names, not categories from the reports.</AssumptionTag>
        </Card>
      </div>

      <SectionTitle>Three risks and opportunities</SectionTitle>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <p className="text-xs font-semibold text-[#A11F16]">Risk</p>
          <h3 className="mt-1 text-lg font-semibold leading-snug text-ink">The rebrand reaches channels we do not monitor</h3>
          <SoWhat
            soWhat="This dataset covers paid print only. A rebrand usually runs on radio, outdoor, digital and social too, so print shows a fraction of Mascom's effort."
            nowWhat="Extend monitoring to at least digital and outdoor before the next quarterly review."
          />
        </Card>
        <Card>
          <p className="text-xs font-semibold text-[#1E7B34]">Opportunity</p>
          <h3 className="mt-1 text-lg font-semibold leading-snug text-ink">BTC leaves product messages to Mascom</h3>
          <SoWhat
            soWhat="BTC's print money goes mainly to its brand line and corporate notices. In mobile money and business services, Mascom is the only voice in print."
            nowWhat="Test a focused print burst for Orange Money or the enterprise offer in the business titles where Mascom runs weekly."
          />
          <AssumptionTag>Opportunity sizing needs Orange outcome data, which is not in this dataset.</AssumptionTag>
        </Card>
        <Card>
          <p className="text-xs font-semibold text-[#A11F16]">Risk</p>
          <h3 className="mt-1 text-lg font-semibold leading-snug text-ink">The monthly reports point in different directions</h3>
          <SoWhat
            soWhat={<>October&rsquo;s charts put the market up 44%; the tables put it down 19%. Mascom&rsquo;s October chart total is {fmtP(163803)} higher than its table.</>}
            nowWhat={<>Use the Adjusted basis for decisions and ask the agency for one reconciled total per month. <a className="underline decoration-orange decoration-2 underline-offset-2" href={hrefFor(url, { page: 'quality' })}>See data quality</a>.</>}
          />
        </Card>
      </div>

      <SectionTitle>Three actions</SectionTitle>
      <div className="grid gap-4 lg:grid-cols-3">
        {[
          {
            n: 1, owner: 'Director of Marketing & Product', title: 'Set a print stance for Orange',
            so: 'Silence in print may be a sound choice or an oversight. Either way it should be a decision.',
            now: 'Confirm actual Orange bookings for July to October, then agree whether Orange holds, tests or returns to print in the next quarter.',
          },
          {
            n: 2, owner: 'Product managers', title: 'Prepare answers to MyZaka, MySurf and Softphone',
            so: 'These are Mascom’s most advertised products and each meets an Orange product head on.',
            now: 'One page per product: Mascom’s claim, Orange’s counter, the channel to use and the date.',
          },
          {
            n: 3, owner: 'Brand and PR managers with the agency', title: 'Fix the monthly report before adding channels',
            so: 'Decisions taken on the chart totals would misread October in both size and direction.',
            now: 'Ask for one reconciled total per month, duplicate checks and actual spend where known, then add digital and earned media.',
          },
        ].map((a) => (
          <Card key={a.n}>
            <p className="text-xs font-semibold text-neutral-500">Action {a.n} · {a.owner}</p>
            <h3 className="mt-1 text-lg font-semibold leading-snug text-ink">{a.title}</h3>
            <SoWhat soWhat={a.so} nowWhat={a.now} />
          </Card>
        ))}
      </div>
      <SourceNote basis={`Insights use tables, charts and Adjusted bases as stated (${BASIS_LABEL.adjusted} unless noted)`} months={ALL} />
    </>
  );
}
