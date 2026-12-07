import { useData } from '../state/DataContext';
import { cumulative } from '../data/insights';
import { BASIS_LABEL } from '../data/types';
import { fmtMonth, fmtPct } from '../lib/format';
import { AssumptionTag, Card, PageHeader, RagDot, SourceNote, type Rag } from '../components/ui';

interface Kpi {
  name: string;
  definition: string;
  chart: string;
  source: string;
  target: string;
  status: Rag;
  value?: string;
  note: string;
}

export function Scorecard() {
  const { rows, chartTotals, selMonths, selReported, basis, reported } = useData();
  const orangeShare = cumulative(rows, basis, chartTotals, selMonths, reported).share('Orange');
  const lastM = [...selReported].reverse().find((m) => cumulative(rows, basis, chartTotals, [m], reported).monthsCounted) ?? selReported[selReported.length - 1];
  const lastShare = cumulative(rows, basis, chartTotals, [lastM], reported).share('Orange');

  const kpis: Kpi[] = [
    {
      name: 'Paid share of voice, all channels',
      definition: 'Orange paid media spend as a share of Orange, Mascom and BTC paid spend across print, radio, TV, outdoor and digital.',
      chart: 'Line by month with a target band; 100% stacked column for the latest month.',
      source: 'Media monitoring agency across all paid channels, at actual spend where available.',
      target: 'To be set by the Director of Marketing & Product.',
      status: 'red',
      value: `${fmtPct(lastShare)} (print, paid only)`,
      note: `Red from current data: Orange holds ${fmtPct(lastShare)} of print, paid spend in ${fmtMonth(lastM)} and ${fmtPct(orangeShare)} over the selected range (${BASIS_LABEL[basis]} basis). Print is one channel, so this is a partial reading.`,
    },
    {
      name: 'Earned share of voice',
      definition: 'Orange mentions in news and online coverage as a share of mentions of the three operators, weighted by outlet reach.',
      chart: 'Stacked area by month, with a table of top outlets.',
      source: 'Media and social listening tool.',
      target: 'To be set.',
      status: 'none',
      note: 'Data not yet available.',
    },
    {
      name: 'Net sentiment',
      definition: 'Positive minus negative mentions as a share of all Orange mentions.',
      chart: 'Line by month for each brand, Orange in the accent colour.',
      source: 'Social listening tool with human-checked sample.',
      target: 'To be set.',
      status: 'none',
      note: 'Data not yet available.',
    },
    {
      name: 'Brand consideration',
      definition: 'Share of mobile users who would consider Orange for their next SIM or plan.',
      chart: 'Column by quarter with confidence intervals, benchmarked to competitors.',
      source: 'Quarterly brand tracker survey.',
      target: 'To be set.',
      status: 'none',
      note: 'Data not yet available.',
    },
    {
      name: 'Campaign-attributed uptake',
      definition: 'New activations or subscriptions for the promoted product during and after a campaign, above a pre-campaign baseline.',
      chart: 'Column per campaign showing uptake above baseline.',
      source: 'Orange sales and activation data, with campaign codes.',
      target: 'Set per campaign brief.',
      status: 'none',
      note: 'Data not yet available.',
    },
    {
      name: 'Cost per reach',
      definition: 'Actual media cost divided by estimated people reached, by channel.',
      chart: 'Bar by channel, sorted, with month-on-month change.',
      source: 'Media invoices plus audience data from publishers and platforms.',
      target: 'To be set per channel.',
      status: 'none',
      note: 'Data not yet available. Rate card values cannot be used here.',
    },
    {
      name: 'Competitor move alerts',
      definition: 'Count of material competitor moves (above 25%, both sources agree, or a new campaign line) and whether Orange has a planned response.',
      chart: 'Alert list with owner and response status.',
      source: 'This platform plus wider media monitoring.',
      target: 'Every alert has a planned response within two weeks.',
      status: 'none',
      note: 'Data not yet available. Mascom’s October rebrand would be the first alert; no response is recorded.',
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Proposed scorecard"
        title="Seven measures for the next phase"
        intro={<p>Current data covers paid print only. This scorecard proposes the measures a full view needs. Six tiles wait for data sources; share of voice can be partly read from print today.</p>}
      />
      <Card className="mb-6">
        <h2 className="text-sm font-semibold text-ink">RAG rule for every measure</h2>
        <ul className="mt-2 grid gap-2 text-sm text-neutral-800 md:grid-cols-3">
          <li className="flex gap-2"><RagDot rag="green" /> <span><strong>Green:</strong> at or above target and stable.</span></li>
          <li className="flex gap-2"><RagDot rag="amber" /> <span><strong>Amber:</strong> within 10% below target, or declining two months running.</span></li>
          <li className="flex gap-2"><RagDot rag="red" /> <span><strong>Red:</strong> more than 10% below target, or a competitor move with no planned response.</span></li>
        </ul>
      </Card>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {kpis.map((k) => (
          <article key={k.name} className={`flex flex-col rounded-lg border p-5 ${k.status === 'none' ? 'border-dashed border-neutral-300' : 'border-neutral-200'}`}>
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-semibold leading-snug text-ink">{k.name}</h3>
              <RagDot rag={k.status} showLabel />
            </div>
            <p className="mt-3 text-2xl font-semibold tracking-tight text-ink tabular">{k.value ?? <span className="text-base font-medium text-neutral-500">Data not yet available</span>}</p>
            <p className="mt-2 text-xs text-neutral-700">{k.note}</p>
            <dl className="mt-4 space-y-2 border-t border-neutral-100 pt-3 text-xs text-neutral-800">
              <div><dt className="font-semibold text-neutral-600">Definition</dt><dd>{k.definition}</dd></div>
              <div><dt className="font-semibold text-neutral-600">Chart</dt><dd>{k.chart}</dd></div>
              <div><dt className="font-semibold text-neutral-600">Data source</dt><dd>{k.source}</dd></div>
              <div><dt className="font-semibold text-neutral-600">Target</dt><dd>{k.target}</dd></div>
            </dl>
          </article>
        ))}
      </div>
      <AssumptionTag>Definitions, chart types and data sources are proposals. Targets are not set; the share of voice Red rating applies the rule against any plausible target, since Orange has been at zero since July 2026.</AssumptionTag>
      <SourceNote note="share of voice tile only; other tiles have no data" />
    </>
  );
}
