"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS, ChartTip, GRID } from "@/components/chart";
import { useDrill } from "@/components/drill";
import { KpiCard } from "@/components/kpi";
import { Card, ErrorBox, PageHeader, Seg, Spinner, Td, Th, TierDot } from "@/components/ui";
import { useApi } from "@/lib/api";
import { SERIES, fmtDate, fmtInt, fmtP, fmtPct, fmtTs } from "@/lib/format";
import { useSession } from "@/lib/session";

const AgentMap = dynamic(() => import("@/components/agent-map"), { ssr: false, loading: () => <div className="h-[420px] rounded-lg bg-panel-2" /> });

export default function Overview() {
  const { qs, filters, setFilters } = useSession();
  const drill = useDrill();
  const { data, error } = useApi<any>(`/overview?${qs()}`);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner label="Loading network" />;
  const h = filters.horizon;
  return (
    <>
      <PageHeader
        title="Network overview"
        sub={<>Cash-out health for {filters.city === "all" ? "all cities" : filters.city}, last {filters.range}. Forecasts from model {data.model_version}, data as of {fmtTs(data.as_of)} CAT. Select any number to see the rows behind it.</>}
        actions={<Link href="/alerts" className="inline-flex h-9 items-center rounded-lg bg-orange px-4 text-sm font-bold hover:bg-[#d9560f]">{data.open_alerts} open alerts →</Link>}
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {data.kpis.map((k: any) => <KpiCard key={k.key} k={k} accent={k.key === "at_risk"} />)}
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card title={`Predicted cash status · P${filters.amount}`} kind="projected"
          source={`Calibrated probability that each live agent holds P${filters.amount} at the selected horizon (model ${data.model_version}).`}
          actions={<Seg size="sm" label="Horizon" value={h} onChange={(horizon) => setFilters({ horizon })}
            options={[{ value: "1h", label: "+1 h" }, { value: "4h", label: "+4 h" }, { value: "eod", label: "Close" }]} />}>
          <AgentMap agents={data.agents} city={filters.city} amount={filters.amount} horizon={h === "eod" ? "close" : h} />
        </Card>
        <Card title="Areas most at risk" kind="projected" source="Mean probability across live agents in the area; 'any' is the chance at least one agent holds the amount (assumes independence).">
          <div className="max-h-[470px] overflow-auto">
            <table className="w-full text-[13px]">
              <thead><tr><Th>Area</Th><Th right>Agents</Th><Th right>Mean p</Th><Th right>Any</Th><Th right>At risk</Th></tr></thead>
              <tbody>
                {data.areas.map((a: any) => (
                  <tr key={a.city + a.area} className="hover:bg-panel-2/60">
                    <Td><div className="font-bold">{a.area}</div><div className="text-[11px] text-mute">{a.city}</div></Td>
                    <Td right>{a.agents}</Td>
                    <Td right><span className="inline-flex items-center gap-1.5"><TierDot p={a[h].mean} size={8} />{fmtP(a[h].mean)}</span></Td>
                    <Td right>{fmtP(a[h].any)}</Td>
                    <Td right>{a[h].at_risk ? <button className="font-bold text-orange-soft hover:underline" onClick={() => drill({ metric: "agents_at_risk", extra: { city: a.city } })}>{a[h].at_risk}</button> : <span className="text-mute">0</span>}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Requests per day" kind="observed" source="Request log, grouped by day.">
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={data.series} margin={{ left: -10, right: 8, top: 4 }} onClick={() => drill({ metric: "requests" })}>
                <CartesianGrid {...GRID} />
                <XAxis dataKey="date" {...AXIS} tickFormatter={fmtDate} minTickGap={24} />
                <YAxis {...AXIS} width={48} tickFormatter={fmtInt} />
                <Tooltip cursor={{ fill: "#24506B55" }} content={<ChartTip fmt={fmtInt} labelFmt={fmtDate} />} />
                <Bar isAnimationActive={false} dataKey="requests" name="Requests" fill={SERIES.baseline} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title="First-time success rate" kind="observed" source="Share of requests where the first agent visited completed the hold. Engine routing starts part-way through the demo period.">
          <div className="h-56">
            <ResponsiveContainer>
              <LineChart data={data.series} margin={{ left: -10, right: 8, top: 4 }}>
                <CartesianGrid {...GRID} />
                <XAxis dataKey="date" {...AXIS} tickFormatter={fmtDate} minTickGap={24} />
                <YAxis {...AXIS} width={48} domain={[0.3, 0.9]} tickFormatter={(v) => fmtPct(v)} />
                <Tooltip content={<ChartTip fmt={(v: number) => fmtPct(v, 1)} labelFmt={fmtDate} />} />
                <Line isAnimationActive={false} dataKey="success" name="First-time success" stroke={SERIES.engine} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    </>
  );
}
