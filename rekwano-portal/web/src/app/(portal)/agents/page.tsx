"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Card, ErrorBox, PageHeader, Seg, Spinner, Td, Th, TierDot } from "@/components/ui";
import { downloadUrl, useApi } from "@/lib/api";
import { TIER, fmtHours, fmtP } from "@/lib/format";
import { useSession } from "@/lib/session";

export default function Agents() {
  const { filters } = useSession();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("live");
  const city = filters.city !== "all" ? `&city=${encodeURIComponent(filters.city)}` : "";
  const { data, error } = useApi<any[]>(`/agents?amount=${filters.amount}${city}`);
  const rows = useMemo(() => (data ?? []).filter((a) => (status === "all" || a.status === status) &&
    (!q || `${a.name} ${a.area} ${a.id}`.toLowerCase().includes(q.toLowerCase()))), [data, q, status]);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  return (
    <>
      <PageHeader title="Agents" sub={`${data.length} agents. Probability is the chance of holding P${filters.amount} in one hour.`}
        actions={<a className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-sm font-bold text-soft hover:text-white" href={downloadUrl("/export/agents.csv")}><Download size={14} />Agents CSV</a>} />
      <Card title="Agent registry" kind="observed" source="Agent registry joined with the current forecast."
        actions={<>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search agents" className="h-8 w-44 rounded-lg border border-line bg-navy px-2.5 text-sm placeholder:text-mute focus:border-sky focus:outline-none" />
          <Seg size="sm" label="Status" value={status} onChange={setStatus} options={["live", "paused", "offboarded", "all"].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) }))} />
        </>}>
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full text-[13px]">
            <thead><tr><Th>Agent</Th><Th>Area</Th><Th>City</Th><Th>Float</Th><Th>Status</Th><Th right>P{filters.amount} +1 h</Th><Th right>Hold success 30d</Th><Th right>Since check-in</Th></tr></thead>
            <tbody>{rows.map((a) => (
              <tr key={a.id} className="hover:bg-panel-2/60">
                <Td><Link className="font-bold text-sky hover:underline" href={`/agents/${a.id}`}>{a.name}</Link><div className="text-[11px] text-mute">{a.id}</div></Td>
                <Td>{a.area}</Td><Td>{a.city}</Td><Td>{a.float_band}</Td><Td>{a.status}</Td>
                <Td right>{a.p_1h != null ? <span className="inline-flex items-center gap-1.5"><TierDot p={a.p_1h} size={8} />{fmtP(a.p_1h)} <span className="text-[11px] text-mute">{TIER[a.tier as keyof typeof TIER].label}</span></span> : "–"}</Td>
                <Td right>{fmtP(a.hold_rate_30d)}</Td><Td right>{fmtHours(a.hours_since_checkin)}</Td>
              </tr>))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
