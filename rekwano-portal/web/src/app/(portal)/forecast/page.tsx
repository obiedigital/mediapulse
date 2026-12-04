"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS, ChartTip, GRID, Legend } from "@/components/chart";
import { Card, ErrorBox, PageHeader, Seg, Spinner, Td, Th, TierDot } from "@/components/ui";
import { useApi } from "@/lib/api";
import { AMOUNTS, SERIES, TIER, fmtHours, fmtP, fmtPct, fmtTs, tierOf, type Tier } from "@/lib/format";
import { useSession } from "@/lib/session";

const H = [["1h", "+1 h"], ["4h", "+4 h"], ["eod", "Close"]] as const;
const AMT_COLORS = ["#3FA7D6", "#2BA36B", "#F2661A", "#B07FD6"]; // validated categorical order (dark panel surface)

export default function Forecast() {
  const { filters } = useSession();
  const [payday, setPayday] = useState<"auto" | "on" | "off">("auto");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"4h" | "1h" | "eod">("4h");
  const city = filters.city !== "all" ? `&city=${encodeURIComponent(filters.city)}` : "";
  const { data, error, loading } = useApi<any>(`/forecast?amount=${filters.amount}&payday=${payday}${city}`);
  const amt = String(filters.amount);

  const rows = useMemo(() => {
    if (!data) return [];
    const s = q.toLowerCase();
    return data.agents
      .filter((a: any) => !s || `${a.name} ${a.area} ${a.id}`.toLowerCase().includes(s))
      .sort((a: any, b: any) => a.p[sort][amt] - b.p[sort][amt]);
  }, [data, q, sort, amt]);

  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner label="Scoring every agent" />;

  const tierCounts = (h: string) => {
    const c: Record<Tier, number> = { strong: 0, likely: 0, unsure: 0, unlikely: 0 };
    data.agents.forEach((a: any) => c[tierOf(a.p[h][amt])]++);
    return c;
  };
  const effect = data.payday_effect_4h[amt];

  return (
    <>
      <PageHeader title="Cash forecast"
        sub={<>Probability that each agent holds P100, P200, P500 or P1000 in one hour, in four hours and at close. As of {fmtTs(data.as_of)} CAT, model {data.model_version}. Status tiers only; no balances.</>}
        actions={<div className="flex items-center gap-2 text-xs text-soft">Payday window
          <Seg size="sm" label="Payday window" value={payday} onChange={setPayday}
            options={[{ value: "auto", label: "Calendar" }, { value: "on", label: "Force on" }, { value: "off", label: "Force off" }]} /></div>} />
      {loading && <div className="mb-2 text-xs text-mute">Updating…</div>}

      <div className="grid gap-3 md:grid-cols-3">
        {H.map(([h, label]) => {
          const c = tierCounts(h);
          const total = data.agents.length || 1;
          return (
            <Card key={h} title={`${label} · ${fmtTs(data.horizons[h]).slice(11)}`} kind="projected"
              source={`Model ${data.model_version}. Payday window ${data.payday[h] ? "active" : "not active"} at this time${payday !== "auto" ? " (forced)" : ""}.`}>
              <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded" role="img" aria-label={`Tier mix at ${label}`}>
                {(Object.keys(TIER) as Tier[]).map((t) => c[t] > 0 && <div key={t} style={{ width: `${(c[t] / total) * 100}%`, background: TIER[t].color }} />)}
              </div>
              <div className="mt-2 grid grid-cols-4 gap-1 text-xs">
                {(Object.keys(TIER) as Tier[]).map((t) => (
                  <div key={t}><div className="text-mute">{TIER[t].label}</div><div className="tabular text-base font-bold">{c[t]}</div></div>
                ))}
              </div>
              {data.payday[h] && <div className="mt-2 text-xs font-bold text-orange-soft">Payday window active</div>}
            </Card>
          );
        })}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Month-end and payday effect" kind="observed" source="First-time success by day of month across the demo period. Payday window = 25th to 2nd.">
          <p className="mb-2 text-sm text-soft">
            Switching the payday window on moves the network&apos;s average chance of holding P{amt} in four hours by{" "}
            <b className="text-white">{(effect * 100).toFixed(1)} pts</b> <span className="text-xs">(projected, model {data.model_version})</span>.
          </p>
          <div className="h-48">
            <ResponsiveContainer>
              <BarChart data={data.effects.day_of_month} margin={{ left: -10, right: 4, top: 4 }}>
                <CartesianGrid {...GRID} />
                <XAxis dataKey="day" {...AXIS} interval={2} />
                <YAxis {...AXIS} width={48} domain={[0.3, 0.9]} tickFormatter={(v) => fmtPct(v)} />
                <Tooltip cursor={{ fill: "#24506B55" }} content={<ChartTip fmt={(v: number) => fmtPct(v, 1)} labelFmt={(l: number) => `Day ${l}`} />} />
                <Bar isAnimationActive={false} dataKey="success" name="First-time success" radius={[4, 4, 0, 0]}>
                  {data.effects.day_of_month.map((d: any) => <Cell key={d.day} fill={d.payday ? SERIES.engine : SERIES.baseline} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <Legend items={[{ label: "Payday window (25th to 2nd)", color: SERIES.engine }, { label: "Rest of month", color: SERIES.baseline }]} />
        </Card>
        <Card title="Success by hour and amount" kind="observed" source="First-time success by hour of request, across the demo period.">
          <div className="h-56">
            <ResponsiveContainer>
              <LineChart data={data.effects.hour} margin={{ left: -10, right: 8, top: 4 }}>
                <CartesianGrid {...GRID} />
                <XAxis dataKey="hour" {...AXIS} tickFormatter={(h) => `${h}:00`} />
                <YAxis {...AXIS} width={48} domain={[0, 1]} tickFormatter={(v) => fmtPct(v)} />
                <Tooltip content={<ChartTip fmt={(v: number) => fmtPct(v, 1)} labelFmt={(h: number) => `${h}:00`} />} />
                {AMOUNTS.map((a, i) => <Line isAnimationActive={false} key={a} dataKey={String(a)} name={`P${a}`} stroke={AMT_COLORS[i]} strokeWidth={a === filters.amount ? 3 : 1.5} dot={false} />)}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <Legend items={AMOUNTS.map((a, i) => ({ label: `P${a}`, color: AMT_COLORS[i] }))} />
        </Card>
      </div>

      <Card className="mt-4" title={`Areas · P${amt}`} kind="projected" source="Mean = expected share of agents holding the amount. Any = chance at least one agent in the area holds it.">
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-[13px]">
            <thead><tr><Th>Area</Th><Th>City</Th><Th right>Agents</Th>{H.map(([h, l]) => <Th key={h} right>{l} mean / any</Th>)}</tr></thead>
            <tbody>{data.areas.map((a: any) => (
              <tr key={a.city + a.area} className="hover:bg-panel-2/60">
                <Td className="font-bold">{a.area}</Td><Td>{a.city}</Td><Td right>{a.agents}</Td>
                {H.map(([h]) => <Td key={h} right><span className="inline-flex items-center gap-1.5"><TierDot p={a[h].mean} size={8} />{fmtP(a[h].mean)}</span><span className="text-mute"> / {fmtP(a[h].any)}</span></Td>)}
              </tr>))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="mt-4" title="Agents" kind="projected" source="Per-agent calibrated probabilities. Sorted lowest first."
        actions={<>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search agent or area" aria-label="Search agents"
            className="h-8 w-48 rounded-lg border border-line bg-navy px-2.5 text-sm placeholder:text-mute focus:border-sky focus:outline-none" />
          <Seg size="sm" label="Sort by" value={sort} onChange={setSort} options={H.map(([h, l]) => ({ value: h, label: `Sort ${l}` }))} />
        </>}>
        <div className="max-h-[560px] overflow-auto">
          <table className="w-full text-[13px]">
            <thead><tr>
              <Th>Agent</Th><Th>Area</Th>{H.map(([h, l]) => <Th key={h} right>P{amt} {l}</Th>)}
              {AMOUNTS.filter((a) => String(a) !== amt).map((a) => <Th key={a} right>P{a} +4 h</Th>)}
              <Th right>Last check-in</Th>
            </tr></thead>
            <tbody>{rows.map((a: any) => (
              <tr key={a.id} className="hover:bg-panel-2/60">
                <Td><Link href={`/agents/${a.id}`} className="font-bold text-sky hover:underline">{a.name}</Link><div className="text-[11px] text-mute">{a.id} · float {a.float_band}</div></Td>
                <Td>{a.area}</Td>
                {H.map(([h]) => <Td key={h} right><span className="inline-flex items-center gap-1.5"><TierDot p={a.p[h][amt]} size={8} />{fmtP(a.p[h][amt])}</span></Td>)}
                {AMOUNTS.filter((x) => String(x) !== amt).map((x) => <Td key={x} right className="text-soft">{fmtP(a.p["4h"][String(x)])}</Td>)}
                <Td right className="text-soft">{a.last_checkin_status === -1 ? "none in 72 h" : `${a.last_checkin_status ? "cash" : "no cash"}, ${fmtHours(a.hours_since_checkin)}`}</Td>
              </tr>))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
