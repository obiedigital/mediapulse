"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS, ChartTip, GRID, Legend } from "@/components/chart";
import { useDrill } from "@/components/drill";
import { Button, Card, ErrorBox, PageHeader, Seg, SevBadge, Spinner, Stat, StatusBadge, Td, Th, TierDot } from "@/components/ui";
import { useApi } from "@/lib/api";
import { ACTION_LABEL, AMOUNTS, EVENT_LABEL, SERIES, TIER, fmtDate, fmtHours, fmtP, fmtTs, tierOf } from "@/lib/format";
import { useSession } from "@/lib/session";

const H = [["1h", "+1 h"], ["4h", "+4 h"], ["eod", "Close"]] as const;
const FEATURE_TEXT: Record<string, (f: any) => string> = {
  "Last check-in": (f) => f.last_checkin_status === -1 ? "No check-in in 72 h" : `"${f.last_checkin_status ? "Cash" : "No cash"}" ${fmtHours(f.hours_since_checkin)} ago`,
  "Hold history": (f) => `${fmtP(f.hold_rate_30d)} success over ${f.holds_30d} holds (30 d)`,
  "Queue load": (f) => `${f.queue_load_3h} completed cash-outs in the last 3 h`,
  "Time of day": (f) => `${Math.floor(f.hour)}:${String(Math.round((f.hour % 1) * 60)).padStart(2, "0")}`,
  Weekday: (f) => ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][f.weekday],
  "Payday window": (f) => (f.payday_window ? "Month-end window" : "Outside payday window"),
  Amount: (f) => `P${f.amount}`,
  "Float band": (f) => ["low", "mid", "high"][f.float_band] + " float",
};

export default function AgentProfile() {
  const { id } = useParams<{ id: string }>();
  const { filters } = useSession();
  const drill = useDrill();
  const [h, setH] = useState<"1h" | "4h" | "eod">("4h");
  const { data, error } = useApi<any>(`/agents/${id}?amount=${filters.amount}&days=30`);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner label="Loading agent" />;
  const a = data.agent;
  const fc = data.forecast.find((f: any) => f.horizon === h);
  const drivers = fc ? Object.entries(fc.contributions).map(([name, v]) => ({ name, v: v as number, text: FEATURE_TEXT[name]?.(fc.features) ?? "" }))
    .sort((x, y) => Math.abs(y.v) - Math.abs(x.v)) : [];
  const rel = data.reliability;
  const pe = data.peers;
  const p1 = data.forecast_all?.["1h"]?.[String(filters.amount)];

  return (
    <>
      <div className="mb-2 text-xs text-mute"><Link href="/agents" className="hover:text-white">Agents</Link> / {a.city} / {a.area}</div>
      <PageHeader title={a.name}
        sub={<>{a.id} · {a.area}, {a.city} · float band {a.float_band} · status {a.status}{p1 != null && <> · now <b className="text-white">{TIER[tierOf(p1)].label}</b> for P{filters.amount}</>}</>}
        actions={<Button variant="outline" onClick={() => drill({ metric: "events", extra: { agent_id: a.id, range: "30d" } })}>All events (30 d)</Button>} />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Card title="Forecast · chance of holding" kind="projected" source={`Calibrated probabilities from the deployed model, as of ${fmtTs(data.as_of)}.`}>
          {data.forecast_all ? (
            <table className="w-full text-[13px]">
              <thead><tr><Th>Amount</Th>{H.map(([k, l]) => <Th key={k} right>{l}</Th>)}</tr></thead>
              <tbody>{AMOUNTS.map((amt) => (
                <tr key={amt} className={amt === filters.amount ? "bg-panel-2/70" : ""}>
                  <Td className="font-bold">P{amt}</Td>
                  {H.map(([k]) => { const p = data.forecast_all[k][String(amt)]; return <Td key={k} right><span className="inline-flex items-center gap-1.5"><TierDot p={p} size={9} />{fmtP(p)}</span></Td>; })}
                </tr>))}
              </tbody>
            </table>
          ) : <p className="text-soft">This agent is not live, so it is not forecast.</p>}
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat label="Holds (30 d)" value={rel.holds} sub={`${fmtP(rel.hold_success)} completed`} />
            <Stat label="Check-ins per day" value={rel.checkins_per_day.toFixed(1)} sub={`${fmtP(rel.checkin_cash_share)} said cash`} />
            <Stat label="Check-in confirmed" value={fmtP(rel.checkin_confirmed)} sub="'Cash' check-ins followed by a paid hold within 3 h" />
          </div>
        </Card>

        <Card title={`Drivers · P${filters.amount} at ${H.find((x) => x[0] === h)![1]}`} kind="projected"
          source="Per-prediction feature contributions (TreeSHAP) in log-odds of the model score, before calibration. Positive pushes towards 'has cash'."
          actions={<Seg size="sm" label="Horizon" value={h} onChange={setH} options={H.map(([v, l]) => ({ value: v, label: l }))} />}>
          {fc && <>
            <div className="mb-2 text-sm text-soft">Prediction: <b className="text-white">{fmtP(fc.p)}</b> ({TIER[fc.tier as keyof typeof TIER].label}) at {fmtTs(fc.at).slice(11)}. Baseline score {fc.base.toFixed(2)}.</div>
            <div className="space-y-1.5">
              {drivers.map((d) => {
                const w = Math.min(50, (Math.abs(d.v) / 1.5) * 50);
                return (
                  <div key={d.name} className="grid grid-cols-[110px_minmax(0,1fr)_52px] items-center gap-2 text-xs sm:grid-cols-[130px_minmax(0,1fr)_52px]">
                    <div><div className="font-bold text-white">{d.name}</div><div className="truncate text-[11px] text-mute" title={d.text}>{d.text}</div></div>
                    <div className="relative h-2.5 rounded bg-navy">
                      <div className="absolute top-[-3px] left-1/2 h-4 border-l border-mute/60" />
                      <div className="absolute top-0 h-full rounded" style={{ [d.v >= 0 ? "left" : "right"]: "50%", width: `${w}%`, background: d.v >= 0 ? SERIES.baseline : SERIES.engine }} />
                    </div>
                    <div className="tabular text-right font-bold">{d.v >= 0 ? "+" : ""}{d.v.toFixed(2)}</div>
                  </div>
                );
              })}
            </div>
            <Legend items={[{ label: "Towards cash", color: SERIES.baseline }, { label: "Towards no cash", color: SERIES.engine }]} />
          </>}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Hold outcomes per day (90 d)" kind="observed" source="Events table: hold_completed and hold_failed.">
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={data.daily} margin={{ left: -16, right: 4, top: 4 }}>
                <CartesianGrid {...GRID} />
                <XAxis dataKey="date" {...AXIS} tickFormatter={fmtDate} minTickGap={28} />
                <YAxis {...AXIS} width={36} allowDecimals={false} />
                <Tooltip cursor={{ fill: "#24506B55" }} content={<ChartTip labelFmt={fmtDate} />} />
                <Bar isAnimationActive={false} dataKey="completed" name="Completed" stackId="h" fill={SERIES.baseline} stroke="#173F59" strokeWidth={1} />
                <Bar isAnimationActive={false} dataKey="failed" name="Failed" stackId="h" fill={SERIES.engine} stroke="#173F59" strokeWidth={1} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <Legend items={[{ label: "Completed", color: SERIES.baseline }, { label: "Failed", color: SERIES.engine }]} />
        </Card>
        <Card title="Queue load by hour (30 d)" kind="observed" source="Average holds per day in each hour; tooltip shows the success rate for that hour.">
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={data.queue} margin={{ left: -16, right: 4, top: 4 }}>
                <CartesianGrid {...GRID} />
                <XAxis dataKey="hour" {...AXIS} tickFormatter={(x) => `${x}:00`} />
                <YAxis {...AXIS} width={40} tickFormatter={(v) => v.toFixed(1)} />
                <Tooltip cursor={{ fill: "#24506B55" }} content={<ChartTip labelFmt={(x: number) => `${x}:00`} fmt={(v: number, p: any) => `${v} per day · ${fmtP(p.payload.success)} success`} />} />
                <Bar isAnimationActive={false} dataKey="per_day" name="Holds" radius={[4, 4, 0, 0]}>
                  {data.queue.map((q: any) => <Cell key={q.hour} fill={q.success < 0.5 ? SERIES.engine : SERIES.baseline} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <Legend items={[{ label: "Hour with under 50% success", color: SERIES.engine }, { label: "Other hours", color: SERIES.baseline }]} />
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Card title="Peer comparison (30 d)" kind="observed" source="Medians over agents in the same area and city. 'Now' is the 1-hour forecast (projected).">
          <table className="w-full text-[13px]">
            <thead><tr><Th></Th><Th right>This agent</Th><Th right>Area median</Th><Th right>City median</Th></tr></thead>
            <tbody>
              {[["Hold success", "success", fmtP], ["Holds per day", "holds_per_day", (v: number) => v?.toFixed(1)], ["Check-ins per day", "checkins_per_day", (v: number) => v?.toFixed(1)], [`P${filters.amount} now (projected)`, "p_now", fmtP]].map(([l, k, f]: any) => (
                <tr key={k}><Td>{l}</Td><Td right className="font-bold">{f(pe.agent[k])}</Td><Td right>{f(pe.area[k])}</Td><Td right>{f(pe.city[k])}</Td></tr>
              ))}
            </tbody>
          </table>
          {pe.rank_in_city && <p className="mt-2 text-sm text-soft">Ranks <b className="text-white">{pe.rank_in_city}</b> of {pe.city_agents} in {a.city} by hold success.</p>}
          <div className="mt-3 text-xs font-bold tracking-wider text-mute uppercase">Agents in {a.area}</div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {pe.area_agents.map((x: any) => (
              <Link key={x.id} href={`/agents/${x.id}`} className={`rounded border px-2 py-1 text-xs ${x.id === a.id ? "border-orange text-white" : "border-line text-soft hover:text-white"}`}>
                {x.id} · {fmtP(x.success)}
              </Link>
            ))}
          </div>
        </Card>
        <Card title="Hold outcomes by amount (30 d)" kind="observed" source="Events table.">
          <table className="w-full text-[13px]">
            <thead><tr><Th>Amount</Th><Th right>Holds</Th><Th right>Completed</Th></tr></thead>
            <tbody>{data.by_amount.map((r: any) => <tr key={r.amount}><Td>P{r.amount}</Td><Td right>{r.holds}</Td><Td right>{fmtP(r.success)}</Td></tr>)}</tbody>
          </table>
          <div className="mt-4 text-xs font-bold tracking-wider text-mute uppercase">Recent alerts</div>
          {data.alerts.length ? (
            <ul className="mt-1 space-y-1.5 text-sm">{data.alerts.map((x: any) => (
              <li key={x.id} className="flex flex-wrap items-center gap-2"><span className="tabular text-xs text-mute">{fmtTs(x.ts)}</span><SevBadge s={x.severity} /><StatusBadge s={x.status} /><span className="text-soft">{ACTION_LABEL[x.suggested_action]}</span></li>
            ))}</ul>
          ) : <p className="mt-1 text-sm text-soft">No alerts for this agent.</p>}
        </Card>
      </div>

      <Card className="mt-4" title="Recent check-ins and holds" kind="observed" source="Events table, newest first. Customer identifiers are hashed.">
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-[13px]">
            <thead><tr><Th>Time</Th><Th>Event</Th><Th right>Amount</Th><Th>Customer (hashed)</Th></tr></thead>
            <tbody>{data.recent_events.map((e: any, i: number) => (
              <tr key={i}><Td className="tabular">{fmtTs(e.ts)}</Td>
                <Td className={e.type === "hold_failed" || e.type === "checkin_no_cash" ? "text-orange-soft" : ""}>{EVENT_LABEL[e.type]}</Td>
                <Td right>{e.amount ? `P${e.amount}` : "–"}</Td><Td className="font-mono text-xs text-soft">{e.customer_hash ?? "–"}</Td></tr>))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
