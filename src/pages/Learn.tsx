import type { ReactNode } from 'react';
import { useData } from '../state/DataContext';
import { change, cumulative } from '../data/insights';
import { isMaterial, totalsByBasis } from '../data/bases';
import { fmtP, fmtPct, fmtPctSigned } from '../lib/format';
import { Card, PageHeader, SectionTitle } from '../components/ui';

function Note({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <h3 className="font-semibold text-ink">{title}</h3>
      <div className="mt-2 space-y-2 text-sm leading-relaxed text-neutral-800">{children}</div>
    </Card>
  );
}

function Exercise({ n, title, task, answer }: { n: number; title: string; task: ReactNode; answer: ReactNode }) {
  return (
    <Card>
      <p className="text-xs font-semibold text-neutral-500">Exercise {n}</p>
      <h3 className="mt-1 font-semibold text-ink">{title}</h3>
      <div className="mt-2 text-sm leading-relaxed text-neutral-800">{task}</div>
      <details className="mt-4 rounded-md bg-neutral-50 p-3 text-sm">
        <summary className="cursor-pointer font-medium text-ink">Show answer</summary>
        <div className="mt-2 leading-relaxed text-neutral-800">{answer}</div>
      </details>
    </Card>
  );
}

export function Learn() {
  const { rows, chartTotals } = useData();
  const ALL = ['2026-07', '2026-08', '2026-09', '2026-10'];
  const t = totalsByBasis(rows, 'tables', chartTotals, ALL);
  const a = totalsByBasis(rows, 'adjusted', chartTotals, ALL);
  const dupAug = rows.filter((r) => r.month === '2026-08' && r.brand_reported === 'BTC' && !r.include).reduce((s, r) => s + r.cost, 0);
  const mT = change(rows, 'tables', chartTotals, 'Mascom', '2026-09', '2026-10');
  const mC = change(rows, 'charts', chartTotals, 'Mascom', '2026-09', '2026-10');
  const mA = change(rows, 'adjusted', chartTotals, 'Mascom', '2026-09', '2026-10');
  const oSepT = cumulative(rows, 'tables', chartTotals, ['2026-09']).share('Orange');
  const bT = change(rows, 'tables', chartTotals, 'BTC', '2026-09', '2026-10');
  const bC = change(rows, 'charts', chartTotals, 'BTC', '2026-09', '2026-10');
  const mascomOctN = rows.filter((r) => r.month === '2026-10' && r.brand_adjusted === 'Mascom' && r.include).length;

  return (
    <>
      <PageHeader eyebrow="Learn" title="How to read this platform" intro={<p>Short notes on the methods behind every page, then five exercises using this dataset.</p>} />

      <div className="grid gap-4 md:grid-cols-2">
        <Note title="Reconciliation">
          <p>Each monthly report gives two totals per brand: the sum of its placement tables and the figure on its headline chart. They should match and usually do not. Reconciling means putting the figures side by side, measuring the gap and explaining it row by row.</p>
          <p>The Adjusted basis starts from the tables, removes flagged duplicates and the excluded vacancy ad, and moves the misfiled row to its correct brand. It is the default because every change is traceable.</p>
        </Note>
        <Note title="Missing and invalid months">
          <p>No report was received for February or March 2026, and May 2026&rsquo;s headline charts are copies of April. Missing months stay blank: no zero bars, no lines drawn through them, no interpolation. A change is only calculated between two consecutive reported months, so April 2026 has no month-on-month figure.</p>
        </Note>
        <Note title="Month-on-month change versus absolute values">
          <p>A percentage change says how fast something moved; the absolute value says how much is at stake. A 100% rise from {fmtP(5000)} matters less than a 20% rise from {fmtP(200000)}. Read both together, and treat a change from zero as undefined.</p>
        </Note>
        <Note title="Materiality threshold">
          <p>A move counts as material when it exceeds 25% <em>and</em> the tables and charts both show it in the same direction. If one source says up and the other says down, the move is a reporting question until resolved.</p>
        </Note>
        <Note title="Confidence ratings">
          <p><strong>High:</strong> sources agree and the cause is visible in the data. <strong>Medium:</strong> sources agree but the cause is inferred, or the move is below the threshold. <strong>Low:</strong> sources disagree on size. <strong>Cannot judge:</strong> the data cannot separate the possible explanations.</p>
        </Note>
        <Note title="Vanity versus business metrics">
          <p>A vanity metric looks good but does not change a decision: number of ads placed, column centimetres, total rate-card value. A business metric links to an outcome Orange cares about: consideration, uptake, cost per reach. This dataset holds mostly the first kind, which is why the scorecard proposes the second.</p>
        </Note>
        <Note title="Share of spend versus share of voice">
          <p>Share of spend is one brand&rsquo;s advertising value as a share of all brands&rsquo; value. Share of voice usually means share of all advertising presence, across channels and often including earned media. Here we only have paid print at rate card, so we always say &ldquo;share of print, paid spend&rdquo; or &ldquo;share of voice (print, paid)&rdquo;.</p>
        </Note>
      </div>

      <SectionTitle>Five exercises</SectionTitle>
      <div className="grid gap-4 md:grid-cols-2">
        <Exercise
          n={1}
          title="Reconcile BTC in August"
          task={<>The BTC table total for August is {fmtP(t['2026-08'].BTC, 2)} and the Adjusted total is {fmtP(a['2026-08'].BTC, 2)}. Use the Data quality page to explain the gap.</>}
          answer={<>The gap is {fmtP((t['2026-08'].BTC ?? 0) - (a['2026-08'].BTC ?? 0), 2)}: one &ldquo;Own Your Mark&rdquo; advert in The Patriot on 30 August is listed twice (flag: duplicate row, {fmtP(dupAug, 2)}). The chart total ({fmtP(chartTotals['2026-08']?.BTC, 2)}) differs again because the chart's category values do not match the table rows.</>}
        />
        <Exercise
          n={2}
          title="Is Mascom's October rise material?"
          task="Compare Mascom's change from September to October on the tables, the charts and the Adjusted basis. Apply the materiality rule, then say how you would describe the rise to the Director."
          answer={<>Tables {fmtPctSigned(mT.pct)}, charts {fmtPctSigned(mC.pct)}, Adjusted {fmtPctSigned(mA.pct)}. Tables and charts agree on direction and both exceed 25%, so the rule says material ({isMaterial(mT.pct, mC.pct) ? 'passes' : 'fails'}). But once the copied week 2 is removed the rise is {fmtPctSigned(mA.pct)}, below the threshold. Say: &ldquo;Mascom increased print spend in October for its rebrand; the size is uncertain, between roughly {fmtPctSigned(mA.pct, 0)} and {fmtPctSigned(mC.pct, 0)}.&rdquo;</>}
        />
        <Exercise
          n={3}
          title="Write a correctly qualified share sentence"
          task="On the tables basis, what is Orange's share in September? Write the sentence you would put in a board paper, then explain why the Adjusted basis gives a different answer."
          answer={<>&ldquo;In September Orange held {fmtPct(oSepT)} of print, paid spend at rate card (tables basis).&rdquo; The Adjusted basis gives 0% because the only Orange item is a vacancy advert, which the report&rsquo;s own rule excludes. Never write &ldquo;share of voice&rdquo; without &ldquo;print, paid&rdquo;.</>}
        />
        <Exercise
          n={4}
          title="Vanity or business metric?"
          task={<>Classify each: (a) Mascom placed {mascomOctN} adverts in October; (b) MyZaka activations rose after the campaign; (c) BTC&rsquo;s rate-card spend in September; (d) Orange brand consideration among 18 to 34 year olds.</>}
          answer="(a) Vanity: a count of ads. (b) Business: an outcome, though it is Mascom's, so only Mascom can measure it. (c) Vanity on its own, useful as competitive context. (d) Business: it links to future purchase and is on the proposed scorecard."
        />
        <Exercise
          n={5}
          title="Rate your confidence in the BTC October fall"
          task="Use the change table on the Trends page and the confidence rules above. What rating would you give, and why?"
          answer={<>High. Tables {fmtPctSigned(bT.pct)} and charts {fmtPctSigned(bC.pct)} agree on direction and both exceed 25%, and the cause is visible: the September AGM notices did not recur and Own Your Mark was scaled back.</>}
        />
      </div>
    </>
  );
}
