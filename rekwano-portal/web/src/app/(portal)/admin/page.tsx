"use client";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download } from "lucide-react";
import { AXIS, ChartTip, GRID, Legend } from "@/components/chart";
import { Button, Card, ErrorBox, PageHeader, Seg, Spinner, Td, Th } from "@/components/ui";
import { api, downloadUrl, useApi } from "@/lib/api";
import { fmtDate, fmtInt, fmtTs } from "@/lib/format";
import { useSession } from "@/lib/session";

const EV_COLORS = { checkin_cash: "#3FA7D6", checkin_no_cash: "#2BA36B", hold_completed: "#F2661A", hold_failed: "#B07FD6" };

function DataQuality() {
  const { data, error } = useApi<any>("/admin/data-quality");
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <Card title="Events per day (14 d)" kind="observed" source="Events table by type.">
        <div className="h-56">
          <ResponsiveContainer>
            <BarChart data={data.daily} margin={{ left: -6, right: 4, top: 4 }}>
              <CartesianGrid {...GRID} />
              <XAxis dataKey="date" {...AXIS} tickFormatter={fmtDate} minTickGap={20} />
              <YAxis {...AXIS} width={48} tickFormatter={fmtInt} />
              <Tooltip cursor={{ fill: "#24506B55" }} content={<ChartTip fmt={fmtInt} labelFmt={fmtDate} />} />
              {Object.entries(EV_COLORS).map(([k, c]) => <Bar isAnimationActive={false} key={k} dataKey={k} stackId="e" fill={c} stroke="#173F59" strokeWidth={1} name={k.replace(/_/g, " ")} />)}
            </BarChart>
          </ResponsiveContainer>
        </div>
        <Legend items={Object.entries(EV_COLORS).map(([k, c]) => ({ label: k.replace(/_/g, " "), color: c }))} />
      </Card>
      <Card title="Checks">
        <ul className="space-y-2 text-sm">
          {data.checks.map((c: any) => (
            <li key={c.name} className="flex items-center justify-between gap-2 rounded-lg bg-panel-2 px-3 py-2">
              <span>{c.name}</span><span className={`tabular font-bold ${c.ok ? "text-good" : "text-orange-soft"}`}>{fmtInt(c.value)} {c.ok ? "OK" : "check"}</span>
            </li>
          ))}
        </ul>
        <div className="mt-3 text-xs font-bold tracking-wider text-mute uppercase">Stale agents (no check-in in 48 h)</div>
        <div className="mt-1 max-h-40 overflow-auto text-sm text-soft">
          {data.stale_agents.slice(0, 30).map((s: any) => <div key={s.id}>{s.name} <span className="text-mute">({s.city}, {s.hours ? `${s.hours} h` : "never"})</span></div>)}
        </div>
      </Card>
    </div>
  );
}

function Users() {
  const { data, reload } = useApi<any[]>("/admin/users");
  if (!data) return <Spinner />;
  const patch = async (id: string, body: any) => { await api(`/admin/users/${id}`, { method: "PATCH", body: JSON.stringify(body) }); reload(); };
  return (
    <table className="w-full text-[13px]">
      <thead><tr><Th>User</Th><Th>Role</Th><Th>City scope</Th><Th>Active</Th></tr></thead>
      <tbody>{data.map((u) => (
        <tr key={u.id}>
          <Td><div className="font-bold">{u.name}</div><div className="text-[11px] text-mute">{u.email}</div></Td>
          <Td><select value={u.role} onChange={(e) => patch(u.id, { role: e.target.value })} aria-label={`Role for ${u.name}`} className="h-8 rounded border border-line bg-navy px-1.5">
            {["ops_lead", "data_team", "area_manager", "admin"].map((r) => <option key={r} value={r}>{r.replace("_", " ")}</option>)}</select></Td>
          <Td><select value={u.scope_city ?? ""} onChange={(e) => patch(u.id, { scope_city: e.target.value })} aria-label={`City scope for ${u.name}`} className="h-8 rounded border border-line bg-navy px-1.5">
            <option value="">All cities</option><option>Gaborone</option><option>Francistown</option></select></Td>
          <Td><input type="checkbox" checked={u.active} onChange={(e) => patch(u.id, { active: e.target.checked })} className="h-4 w-4 accent-orange" aria-label={`${u.name} active`} /></Td>
        </tr>))}
      </tbody>
    </table>
  );
}

function ApiKeys() {
  const { data, reload } = useApi<any[]>("/admin/api-keys");
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  if (!data) return <Spinner />;
  const create = async () => { if (!name) return; const r = await api<any>("/admin/api-keys", { method: "POST", body: JSON.stringify({ name }) }); setCreated(r.key); setName(""); reload(); };
  return (
    <>
      <div className="mb-2 flex gap-2"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Key name, e.g. check-in feed" aria-label="Key name" className="h-8 flex-1 rounded-lg border border-line bg-navy px-2 text-sm" /><Button size="sm" onClick={create}>Create key</Button></div>
      {created && <div className="mb-2 rounded-lg border border-orange/60 bg-orange/10 p-2 text-xs">Copy this key now; only its hash is stored:<code className="mt-1 block break-all text-white">{created}</code></div>}
      <table className="w-full text-[13px]">
        <thead><tr><Th>Name</Th><Th>Prefix</Th><Th>Created</Th><Th></Th></tr></thead>
        <tbody>{data.map((k) => (
          <tr key={k.id}><Td>{k.name}</Td><Td className="font-mono text-xs">{k.prefix}…</Td><Td className="text-soft">{fmtTs(k.created_at)} by {k.created_by}</Td>
            <Td right>{k.revoked_at ? <span className="text-mute">revoked</span> : <Button size="sm" variant="danger" onClick={async () => { await api(`/admin/api-keys/${k.id}`, { method: "DELETE" }); reload(); }}>Revoke</Button>}</Td></tr>))}
        </tbody>
      </table>
      {!data.length && <p className="text-sm text-soft">No keys. Keys let a backend push events to <code>POST /api/ingest/events</code>.</p>}
    </>
  );
}

function Governance() {
  const { me, refreshMe } = useSession();
  const { data: tenants, reload } = useApi<any[]>("/admin/tenants");
  const [ret, setRet] = useState<number | "">("");
  const [dsa, setDsa] = useState("");
  const [purge, setPurge] = useState<any>(null);
  const t = tenants?.find((x) => x.current);
  const save = async (body: any) => { await api("/admin/settings", { method: "PATCH", body: JSON.stringify(body) }); reload(); refreshMe(); };
  const [nt, setNt] = useState({ id: "", name: "" });
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Data protection">
        {t && <div className="space-y-3 text-sm">
          <div>
            <div className="font-bold">Retention</div>
            <p className="text-xs text-soft">Events, requests and access logs older than this are deleted by the purge job. Currently {t.retention_days} days.</p>
            <div className="mt-1 flex flex-wrap gap-2">
              <input type="number" min={30} max={3650} value={ret} onChange={(e) => setRet(e.target.value ? +e.target.value : "")} placeholder={String(t.retention_days)} aria-label="Retention days" className="h-8 w-28 rounded-lg border border-line bg-navy px-2" />
              <Button size="sm" variant="outline" onClick={() => ret && save({ retention_days: ret })}>Save</Button>
              <Button size="sm" variant="outline" onClick={async () => setPurge(await api("/admin/retention/purge?dry_run=true", { method: "POST" }))}>Preview purge</Button>
            </div>
            {purge && <div className="mt-2 rounded-lg bg-panel-2 p-2 text-xs">Before {fmtTs(purge.cutoff)}: {fmtInt(purge.events)} events, {fmtInt(purge.requests)} requests, {fmtInt(purge.access_log)} access-log rows.{" "}
              {purge.dry_run && (purge.events + purge.requests + purge.access_log > 0) && <Button size="sm" variant="danger" className="ml-2" onClick={async () => { if (confirm("Delete these rows permanently?")) setPurge(await api("/admin/retention/purge?dry_run=false", { method: "POST" })); }}>Purge now</Button>}</div>}
          </div>
          <div>
            <div className="font-bold">Data-sharing agreement</div>
            <p className="text-xs text-soft">Required before any operator data is loaded into a production tenant. Event ingestion is refused until one is recorded.</p>
            <p className="mt-1 text-xs">{t.dsa_reference ? <>Recorded: <b>{t.dsa_reference}</b> on {fmtTs(t.dsa_signed_at)}</> : <span className="text-orange-soft">None recorded{me?.tenant.is_demo ? " (demo tenant: synthetic data only)" : ""}.</span>}</p>
            <div className="mt-1 flex gap-2"><input value={dsa} onChange={(e) => setDsa(e.target.value)} placeholder="Agreement reference" aria-label="Agreement reference" className="h-8 flex-1 rounded-lg border border-line bg-navy px-2" />
              <Button size="sm" variant="outline" onClick={() => dsa && save({ dsa_reference: dsa })}>Record</Button></div>
          </div>
          <p className="text-xs text-mute">Customer identifiers are hashed on arrival; balances, PINs and wallet contents are never accepted. Every API call is written to the access log.</p>
        </div>}
      </Card>
      <Card title="Tenants">
        <table className="w-full text-[13px]">
          <thead><tr><Th>Tenant</Th><Th right>Agents</Th><Th>Type</Th><Th>DSA</Th></tr></thead>
          <tbody>{tenants?.map((x) => <tr key={x.id}><Td><b>{x.name}</b><div className="text-[11px] text-mute">{x.id}{x.current ? " · current" : ""}</div></Td><Td right>{x.agents}</Td><Td>{x.is_demo ? "Demo" : "Production"}</Td><Td>{x.dsa_reference ? "Recorded" : "–"}</Td></tr>)}</tbody>
        </table>
        <div className="mt-3 flex flex-wrap gap-2">
          <input value={nt.id} onChange={(e) => setNt({ ...nt, id: e.target.value })} placeholder="tenant-id" aria-label="Tenant id" className="h-8 w-32 rounded-lg border border-line bg-navy px-2 text-sm" />
          <input value={nt.name} onChange={(e) => setNt({ ...nt, name: e.target.value })} placeholder="Display name" aria-label="Tenant name" className="h-8 flex-1 rounded-lg border border-line bg-navy px-2 text-sm" />
          <Button size="sm" variant="outline" onClick={async () => { await api("/admin/tenants", { method: "POST", body: JSON.stringify(nt) }); setNt({ id: "", name: "" }); reload(); }}>Add tenant</Button>
        </div>
        <p className="mt-2 text-xs text-mute">New tenants are production tenants: isolated data, ingestion off until a data-sharing agreement is recorded.</p>
      </Card>
    </div>
  );
}

function Sources() {
  const { data } = useApi<any[]>("/admin/data-sources");
  if (!data) return <Spinner />;
  return (
    <table className="w-full text-[13px]">
      <thead><tr><Th>Source</Th><Th>Kind</Th><Th>Status</Th><Th right>Rows</Th><Th>Last sync</Th></tr></thead>
      <tbody>{data.map((d) => <tr key={d.id}><Td><b>{d.name}</b><div className="text-[11px] text-mute">{d.notes}</div></Td><Td>{d.kind}</Td><Td className={d.status === "active" ? "text-good" : "text-orange-soft"}>{d.status.replace("_", " ")}</Td><Td right>{fmtInt(d.rows)}</Td><Td className="text-soft">{fmtTs(d.last_sync_at)}</Td></tr>)}</tbody>
    </table>
  );
}

function AccessLog() {
  const { data } = useApi<any[]>("/admin/access-log?limit=200");
  if (!data) return <Spinner />;
  return (
    <div className="max-h-96 overflow-auto">
      <table className="w-full text-[13px]">
        <thead><tr><Th>Time (UTC)</Th><Th>User</Th><Th>Role</Th><Th>Request</Th><Th right>Status</Th></tr></thead>
        <tbody>{data.map((r, i) => <tr key={i}><Td className="tabular whitespace-nowrap">{r.ts.replace("T", " ")}</Td><Td>{r.user_id ?? "–"}</Td><Td>{r.role ?? "–"}</Td><Td className="max-w-md truncate font-mono text-xs">{r.method} {r.path}</Td><Td right>{r.status}</Td></tr>)}</tbody>
      </table>
    </div>
  );
}

export default function Admin() {
  const { can } = useSession();
  const [tab, setTab] = useState("quality");
  if (!can("admin")) return <ErrorBox error="Admin is for the reKwano admin role." />;
  const exports = ["agents", "alerts", "audit", "forecast", "model_runs", "access_log"];
  return (
    <>
      <PageHeader title="Admin" sub="Data quality, tenants, roles, data sources, API keys, retention and exports." />
      <div className="mb-4 overflow-x-auto"><Seg label="Admin section" value={tab} onChange={setTab} options={[
        { value: "quality", label: "Data quality" }, { value: "governance", label: "Tenants and data protection" }, { value: "users", label: "Users and roles" },
        { value: "sources", label: "Data sources and keys" }, { value: "export", label: "Export and access log" }]} /></div>
      {tab === "quality" && <DataQuality />}
      {tab === "governance" && <Governance />}
      {tab === "users" && <Card title="Users and roles"><Users /><p className="mt-2 text-xs text-mute">With SSO, roles come from the identity provider&apos;s <code>roles</code> claim; this table maps demo personas.</p></Card>}
      {tab === "sources" && <div className="grid gap-4 lg:grid-cols-2"><Card title="Data sources"><Sources /></Card><Card title="API keys"><ApiKeys /></Card></div>}
      {tab === "export" && <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <Card title="Export CSV"><div className="grid gap-2">{exports.map((e) => <a key={e} href={downloadUrl(`/export/${e}.csv`)} className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm hover:border-sky"><Download size={14} />{e.replace("_", " ")}</a>)}</div>
          <p className="mt-2 text-xs text-mute">Demo exports start with a DEMO DATA line.</p></Card>
        <Card title="Access log" kind="observed" source="Every API request: who, what, when."><AccessLog /></Card>
      </div>}
    </>
  );
}
