"use client";
import Link from "next/link";
import { ChevronDown, ChevronRight, Download, RefreshCw } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import { Button, Card, ErrorBox, KindBadge, PageHeader, Seg, SevBadge, Spinner, StatusBadge, Td, Th } from "@/components/ui";
import { api, downloadUrl, getToken, useApi } from "@/lib/api";
import { ACTION_LABEL, fmtTs } from "@/lib/format";
import { useSession } from "@/lib/session";

function AlertDetail({ id, onChange }: { id: number; onChange: () => void }) {
  const { can } = useSession();
  const { data, error, reload } = useApi<any>(`/alerts/${id}`);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  const move = async (to: string) => {
    setBusy(true);
    setErr(null);
    try {
      await api(`/alerts/${id}/transition`, { method: "POST", body: JSON.stringify({ to, note }) });
      setNote("");
      await reload();
      onChange();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  const next: Record<string, [string, string][]> = {
    open: [["actioned", "Mark actioned"], ["resolved", "Resolve"]],
    actioned: [["resolved", "Resolve"], ["open", "Reopen"]],
    resolved: [["open", "Reopen"]],
  };
  return (
    <div className="grid gap-4 p-3 lg:grid-cols-2">
      <div>
        <div className="text-xs text-mute uppercase tracking-wider font-bold">Suggested action</div>
        <div className="mt-1 font-bold">{data.action_label}</div>
        <p className="text-sm text-soft">{data.action_detail}</p>
        <div className="mt-3 text-xs text-mute uppercase tracking-wider font-bold">Why</div>
        <p className="text-sm text-soft">{data.reason}</p>
        {can("alerts:write") ? (
          <div className="mt-3">
            <label className="text-xs text-mute" htmlFor={`note-${id}`}>Note for the audit trail</label>
            <textarea id={`note-${id}`} value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={2000}
              placeholder="What was done, by whom, and the outcome"
              className="mt-1 w-full rounded-lg border border-line bg-navy p-2 text-sm placeholder:text-mute focus:border-sky focus:outline-none" />
            <div className="mt-2 flex flex-wrap gap-2">
              {next[data.status].map(([to, label]) => (
                <Button key={to} size="sm" variant={to === "actioned" ? "primary" : "outline"} disabled={busy} onClick={() => move(to)}>{label}</Button>
              ))}
            </div>
            {err && <div className="mt-2"><ErrorBox error={err} /></div>}
          </div>
        ) : <p className="mt-3 text-xs text-mute">Your role can view alerts but not change their status.</p>}
      </div>
      <div>
        <div className="text-xs text-mute uppercase tracking-wider font-bold">Audit trail</div>
        <ol className="mt-2 space-y-2 border-l border-line pl-3">
          {data.events.map((e: any) => (
            <li key={e.id} className="text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="tabular text-xs text-mute">{fmtTs(e.ts)}</span>
                <span className="font-bold">{e.actor}</span>
                <span className="text-soft">{e.from ? `${e.from} → ${e.to}` : `raised (${e.to})`}</span>
              </div>
              {e.note && <div className="text-soft">{e.note}</div>}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function AuditLog() {
  const { data, error } = useApi<any[]>(`/audit?limit=300`);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  return (
    <div className="max-h-[600px] overflow-auto">
      <table className="w-full text-[13px]">
        <thead><tr><Th>Time</Th><Th>Actor</Th><Th>Change</Th><Th>Agent</Th><Th>Alert</Th><Th>Note</Th></tr></thead>
        <tbody>{data.map((e) => (
          <tr key={e.id} className="hover:bg-panel-2/60">
            <Td className="tabular whitespace-nowrap">{fmtTs(e.ts)}</Td><Td>{e.actor}</Td>
            <Td>{e.from ? `${e.from} → ${e.to}` : "raised"}</Td>
            <Td><Link className="text-sky hover:underline" href={`/agents/${e.agent.id}`}>{e.agent.name}</Link></Td>
            <Td>#{e.alert_id} <SevBadge s={e.severity} /></Td><Td className="text-soft">{e.note}</Td>
          </tr>))}
        </tbody>
      </table>
    </div>
  );
}

export default function Alerts() {
  const { filters, can } = useSession();
  const [status, setStatus] = useState("active");
  const [sev, setSev] = useState("");
  const [tab, setTab] = useState<"queue" | "audit">("queue");
  const [open, setOpen] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const city = filters.city !== "all" ? `&city=${encodeURIComponent(filters.city)}` : "";
  const { data, error, reload } = useApi<any>(`/alerts?status=${status}${sev ? `&severity=${sev}` : ""}${city}&days=14`);

  // live feed: refresh when anyone changes an alert
  useEffect(() => {
    const t = getToken();
    if (!t) return;
    const es = new EventSource(`/api/stream?access_token=${encodeURIComponent(t)}`);
    es.onmessage = () => reload();
    return () => es.close();
  }, [reload]);

  const generate = async () => {
    const r = await api<{ created: number }>("/alerts/generate", { method: "POST" });
    setMsg(r.created ? `${r.created} new alerts raised from the current forecast.` : "No new alerts: every at-risk agent already has an open or actioned alert.");
    reload();
  };

  return (
    <>
      <PageHeader title="Alerts and actions"
        sub="Agents likely to run low in the next four hours, ranked by risk, with one suggested action each. Every status change is written to the audit trail."
        actions={<>
          {can("alerts:write") && <Button onClick={generate}><RefreshCw size={14} />Raise alerts from forecast</Button>}
          {can("export") && <a className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-sm font-bold text-soft hover:text-white" href={downloadUrl("/export/audit.csv")}><Download size={14} />Audit CSV</a>}
        </>} />
      {msg && <div className="mb-3 rounded-lg border border-sky/40 bg-teal/20 p-2.5 text-sm">{msg}</div>}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Seg label="View" value={tab} onChange={setTab} options={[{ value: "queue", label: "Action queue" }, { value: "audit", label: "Audit trail" }]} />
        {tab === "queue" && <>
          <Seg label="Status" value={status} onChange={setStatus} options={[
            { value: "active", label: `Active (${(data?.counts.open ?? 0) + (data?.counts.actioned ?? 0)})` },
            { value: "open", label: `Open (${data?.counts.open ?? 0})` },
            { value: "actioned", label: `Actioned (${data?.counts.actioned ?? 0})` },
            { value: "resolved", label: `Resolved (${data?.counts.resolved ?? 0})` },
            { value: "all", label: "All 14 days" }]} />
          <Seg label="Severity" value={sev} onChange={setSev} options={[{ value: "", label: "Any" }, { value: "critical", label: "Critical" }, { value: "high", label: "High" }, { value: "medium", label: "Medium" }]} />
        </>}
      </div>
      {tab === "audit" ? <Card title="Alert audit trail" kind="observed" source="Append-only alert_events table."><AuditLog /></Card> : (
        <Card title="Action queue" kind="projected" source="Raised when an agent's 4-hour chance of holding P200 drops under 45%, or P500 under 25% with P200 under 60%.">
          {error && <ErrorBox error={error} />}
          {!data ? <Spinner /> : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead><tr><Th></Th><Th>Severity</Th><Th>Agent</Th><Th right>Risk</Th><Th>Suggested action</Th><Th>Status</Th><Th>Raised</Th><Th>Owner</Th></tr></thead>
                <tbody>
                  {data.alerts.map((a: any) => (
                    <Fragment key={a.id}>
                      <tr className="cursor-pointer hover:bg-panel-2/60" onClick={() => setOpen(open === a.id ? null : a.id)}>
                        <Td>{open === a.id ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</Td>
                        <Td><SevBadge s={a.severity} /></Td>
                        <Td><Link onClick={(e) => e.stopPropagation()} className="font-bold text-sky hover:underline" href={`/agents/${a.agent.id}`}>{a.agent.name}</Link><div className="text-[11px] text-mute">{a.agent.area}, {a.agent.city}</div></Td>
                        <Td right className="font-bold">{Math.round(a.risk * 100)}%</Td>
                        <Td>{ACTION_LABEL[a.suggested_action]}<div className="max-w-md truncate text-[11px] text-mute">{a.action_detail}</div></Td>
                        <Td><StatusBadge s={a.status} /></Td>
                        <Td className="tabular whitespace-nowrap text-soft">{fmtTs(a.ts)}</Td>
                        <Td className="text-soft">{a.actioned_by ?? "–"}</Td>
                      </tr>
                      {open === a.id && <tr key={`${a.id}-d`}><td colSpan={8} className="border-t border-line/50 bg-panel-2/50"><AlertDetail id={a.id} onChange={reload} /></td></tr>}
                    </Fragment>
                  ))}
                </tbody>
              </table>
              {!data.alerts.length && <p className="p-4 text-soft">No alerts match these filters.</p>}
              <p className="mt-2 text-xs text-mute">Risk = 1 − chance of holding P200 in four hours. <KindBadge kind="projected" /></p>
            </div>
          )}
        </Card>
      )}
    </>
  );
}
