"use client";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS, ChartTip, GRID, Legend } from "@/components/chart";
import { useDrill } from "@/components/drill";
import { KpiCard } from "@/components/kpi";
import { Card, ErrorBox, KindBadge, PageHeader, Spinner, Td, Th } from "@/components/ui";
import { useApi } from "@/lib/api";
import { SERIES, fmtDate, fmtInt, fmtPct } from "@/lib/format";
import { useSession } from "@/lib/session";

export default function Impact() {
  const { filters } = useSession();
  const drill = useDrill();
  const range = filters.range === "24h" || filters.range === "7d" ? filters.range : filters.range;
  const city = filters.city !== "all" ? `&city=${encodeURIComponent(filters.city)}` : "";
  const { data, error } = useApi<any>(`/impact?range=${range}${city}`);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  return (
    <>
      <PageHeader title="Customer impact"
        sub={<>What engine routing changes for customers, over {fmtInt(data.engine_requests)} engine-routed requests in the last {filters.range}. Counterfactuals compare the engine&apos;s pick with the last check-in rule&apos;s pick for the same request, so they are Simulated. Minutes saved rest on an assumption of {data.assumptions.minutes_per_wasted_trip} minutes per wasted trip.</>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {data.kpis.map((k: any) => <KpiCard key={k.key} k={k} extra={{ range }} accent={k.key === "avoided"} />)}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="First-time success, engine vs rule" kind="simulated" source="Same requests; the rule's outcome is simulated with the same random draw.">
          <div className="h-56">
            <ResponsiveContainer>
              <LineChart data={data.series} margin={{ left: -10, right: 8, top: 4 }}>
                <CartesianGrid {...GRID} />
                <XAxis dataKey="date" {...AXIS} tickFormatter={fmtDate} minTickGap={24} />
                <YAxis {...AXIS} width={48} domain={[0.3, 1]} tickFormatter={(v) => fmtPct(v)} />
                <Tooltip content={<ChartTip fmt={(v: number) => fmtPct(v, 1)} labelFmt={fmtDate} />} />
                <Line isAnimationActive={false} dataKey="engine" name="Engine" stroke={SERIES.engine} strokeWidth={2} dot={false} />
                <Line isAnimationActive={false} dataKey="rule" name="Last check-in rule" stroke={SERIES.baseline} strokeWidth={2} dot={false} strokeDasharray="5 3" />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <Legend items={[{ label: "Engine", color: SERIES.engine }, { label: "Last check-in rule", color: SERIES.baseline, dashed: true }]} />
        </Card>
        <Card title="Failed cash-outs avoided per day" kind="simulated" source="Requests where the engine's pick paid out and the rule's pick would not.">
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={data.series} margin={{ left: -10, right: 8, top: 4 }} onClick={() => drill({ metric: "avoided", extra: { range } })}>
                <CartesianGrid {...GRID} />
                <XAxis dataKey="date" {...AXIS} tickFormatter={fmtDate} minTickGap={24} />
                <YAxis {...AXIS} width={48} />
                <Tooltip cursor={{ fill: "#24506B55" }} content={<ChartTip fmt={fmtInt} labelFmt={fmtDate} />} />
                <Bar isAnimationActive={false} dataKey="avoided" name="Avoided" fill={SERIES.engine} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.2fr)]">
        <Card title="Churn-risk cohorts" source="Customers with repeated failed cash-outs in the window. Observed = what happened; the simulated columns re-count the same engine-routed requests under each routing.">
          <table className="w-full text-[13px]">
            <thead><tr><Th>Cohort</Th>
              {([["Actual", "observed"], ["Under rule", "simulated"], ["Under engine", "simulated"]] as const).map(([l, k]) => (
                <Th key={l} right><div className="flex flex-col items-end gap-1">{l}<KindBadge kind={k} /></div></Th>))}
            </tr></thead>
            <tbody>{data.cohorts.map((c: any) => (
              <tr key={c.key}>
                <Td className="whitespace-nowrap">{c.label}</Td>
                <Td right><button className="font-bold text-sky hover:underline" onClick={() => drill({ metric: c.key, extra: { range } })}>{fmtInt(c.observed)}</button></Td>
                <Td right>{fmtInt(c.sim_rule)}</Td><Td right>{fmtInt(c.sim_engine)}</Td>
              </tr>))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-mute">Customers are identified only by hashed IDs. Observed counts include the period before engine routing when the range covers it.</p>
        </Card>
        <Card title="By area" kind="simulated" source="Engine-routed requests per area.">
          <div className="max-h-80 overflow-auto">
            <table className="w-full text-[13px]">
              <thead><tr><Th>Area</Th><Th>City</Th><Th right>Requests</Th><Th right>Engine</Th><Th right>Rule</Th><Th right>Avoided</Th></tr></thead>
              <tbody>{data.areas.map((a: any) => (
                <tr key={a.city + a.area}><Td className="font-bold">{a.area}</Td><Td>{a.city}</Td><Td right>{fmtInt(a.requests)}</Td><Td right>{fmtPct(a.engine)}</Td><Td right>{fmtPct(a.rule)}</Td><Td right className="font-bold">{fmtInt(a.avoided)}</Td></tr>))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </>
  );
}
