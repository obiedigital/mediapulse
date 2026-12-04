/* Static-preview stand-in for src/lib/api.ts. Same exports; answers from a snapshot of the
   demo API (public/data, written by export_data.py) instead of calling the server.
   Alert actions and saved views work in memory for the visit. Everything is DEMO DATA. */
import { useCallback, useEffect, useRef, useState } from "react";
import { sandboxRun } from "./sandbox";

const TOKEN_KEY = "rekwano.token";
let memToken: string | null = null;

export function getToken(): string | null {
  try { return localStorage.getItem(TOKEN_KEY) ?? memToken; } catch { return memToken; }
}
export function setToken(t: string | null) {
  memToken = t;
  try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch {}
}

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const AMOUNTS = [100, 200, 500, 1000];
const HORIZONS = ["1h", "4h", "eod"];
const AT_RISK = 0.45;
const STATIC = "Not available in this static preview: it runs on a snapshot of the demo data. Run the full portal (README) to use this.";

let core: any = null;
const files = new Map<string, Promise<any>>();
function file(path: string) {
  if (!files.has(path)) {
    files.set(path, fetch(`./data/${path}`).then((r) => {
      if (!r.ok) throw new ApiError(404, "Not found in the demo snapshot.");
      return r.json();
    }));
  }
  return files.get(path)!;
}
export async function loadCore() {
  core = await file("core.json");
  if (!getToken()) setToken("u-ops");
  return core;
}

// ---------------------------------------------------------------- state for this visit ----------
let alertSeq = 1_000_000;
const views: any[] = [];
let viewSeq = 1;

function me() {
  const t = getToken();
  const m = t && core.me[t];
  if (!m) throw new ApiError(401, "Pick a demo role.");
  return m;
}
const can = (perm: string) => me().permissions.includes(perm);
function scopeCity(q: URLSearchParams): string | null {
  const s = me().user.scope_city;
  if (s) return s;
  const c = q.get("city");
  return c && c !== "all" ? c : null;
}
const cityKey = (c: string | null) => c ?? "all";
const tier = (p: number) => (p >= 0.75 ? "strong" : p >= 0.6 ? "likely" : p >= 0.4 ? "unsure" : "unlikely");
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

function fcAgents(mode = "auto", city: string | null = null): any[] {
  return core.forecast[mode].agents.filter((a: any) => !city || a.city === city);
}
function areaRollup(agents: any[], amount: number) {
  const by = new Map<string, any[]>();
  for (const a of agents) {
    const k = `${a.city}|${a.area}`;
    if (!by.has(k)) by.set(k, []);
    by.get(k)!.push(a);
  }
  const rows = [...by.entries()].map(([k, items]) => {
    const [city, area] = k.split("|");
    const row: any = { city, area, agents: items.length };
    for (const h of HORIZONS) {
      const ps = items.map((x) => x.p[h][String(amount)]);
      row[h] = { mean: r4(mean(ps)), any: r4(1 - ps.reduce((acc, p) => acc * (1 - p), 1)), at_risk: ps.filter((p) => p < AT_RISK).length };
    }
    return row;
  });
  rows.sort((a, b) => a["4h"].mean - b["4h"].mean);
  return rows;
}
const alertAgentCity = (a: any) => a.agent.city;
const summary = ({ events: _e, ...rest }: any) => rest;
function km(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371, d = Math.PI / 180;
  const x = Math.sin(((lat2 - lat1) * d) / 2) ** 2 + Math.cos(lat1 * d) * Math.cos(lat2 * d) * Math.sin(((lng2 - lng1) * d) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
function nowIso() {
  return core.me["u-ops"].as_of as string;
}

// ---------------------------------------------------------------- routes ---------------------------
async function get(path: string, q: URLSearchParams): Promise<any> {
  const amount = Number(q.get("amount") ?? 200);
  if (path === "/auth/personas") return core.personas;
  if (path === "/me") return me();
  me();
  const city = scopeCity(q);

  if (path === "/overview") {
    const range = q.get("range") ?? "7d", h = q.get("horizon") ?? "4h";
    const base = core.overview[`${cityKey(city)}|${range}|${amount}|${h}`];
    const agents = fcAgents("auto", city);
    return {
      ...base,
      open_alerts: core.alerts.filter((a: any) => a.status === "open" && (!city || alertAgentCity(a) === city)).length,
      agents: agents.map((a) => ({ id: a.id, name: a.name, area: a.area, city: a.city, lat: a.lat, lng: a.lng, float_band: a.float_band, p: a.p[h][String(amount)], p_all: a.p })),
      areas: areaRollup(agents, amount),
    };
  }
  if (path === "/forecast") {
    const mode = q.get("payday") ?? "auto";
    const fc = core.forecast[mode];
    const agents = fcAgents(mode, city);
    const on = new Map(fcAgents("on").map((a) => [a.id, a]));
    const off = new Map(fcAgents("off").map((a) => [a.id, a]));
    const effect: any = {};
    for (const amt of AMOUNTS) effect[amt] = agents.length ? r4(mean(agents.map((a) => on.get(a.id).p["4h"][amt] - off.get(a.id).p["4h"][amt]))) : 0;
    return { as_of: fc.as_of, model_version: fc.model_version, horizons: fc.horizons, payday: fc.payday, payday_mode: fc.payday_mode,
      agents, areas: areaRollup(agents, amount), payday_effect_4h: effect, effects: core.effects[cityKey(city)] };
  }
  if (path === "/agents") {
    const fc = new Map(fcAgents().map((a) => [a.id, a]));
    return core.registry.filter((a: any) => !city || a.city === city).map((a: any) => {
      const pv = fc.get(a.id)?.p["1h"][String(amount)] ?? null;
      return { ...a, p_1h: pv, tier: pv == null ? null : tier(pv) };
    });
  }
  let m = path.match(/^\/agents\/([A-Za-z0-9-]+)$/);
  if (m) {
    const reg = core.registry.find((a: any) => a.id === m![1]);
    if (!reg || (city && reg.city !== city)) throw new ApiError(404, "Agent not found.");
    const prof = await file(`agents/${m[1]}.json`);
    const fc = new Map(fcAgents().map((a) => [a.id, a]));
    const pNow = (id: string) => fc.get(id)?.p["1h"][String(amount)] ?? null;
    const peers = structuredClone(prof.peers);
    if (peers?.area_agents) {
      for (const x of peers.area_agents) x.p_now = pNow(x.id);
      const ps = (ids: string[]) => median(ids.map(pNow).filter((v): v is number => v != null));
      peers.agent.p_now = pNow(m[1]);
      peers.area.p_now = ps(peers.area_agents.map((x: any) => x.id));
      peers.city.p_now = ps(core.registry.filter((a: any) => a.city === reg.city).map((a: any) => a.id));
    }
    const { explain, events_drill: _e, ...rest } = prof;
    return { ...rest, peers, forecast: explain[String(amount)] ?? explain["200"],
      alerts: core.alerts.filter((a: any) => a.agent.id === m![1]).map(summary) };
  }

  if ((m = path.match(/^\/drill\/(.+)$/))) {
    const metric = m[1], range = q.get("range") ?? "7d", h = q.get("horizon") ?? "4h";
    if (["requests", "requests_failed", "avoided", "cohort_2", "cohort_3", "cohort_4"].includes(metric)) {
      const d = (await file(`drill/${metric}_${cityKey(city)}.json`))[range];
      return { ...d, note: d.total > d.rows.length ? `Static preview: newest ${d.rows.length} of ${d.total.toLocaleString("en-GB")} rows.` : undefined };
    }
    if (metric === "events") {
      const id = q.get("agent_id");
      if (!id) throw new ApiError(501, STATIC);
      return (await file(`agents/${id}.json`)).events_drill;
    }
    if (metric === "agents_live" || metric === "agents_at_risk") {
      const fc = new Map(fcAgents().map((a) => [a.id, a]));
      let rows = core.registry.filter((a: any) => !city || a.city === city).map((a: any) => {
        const f = fc.get(a.id);
        return { agent: { id: a.id, name: a.name }, city: a.city, area: a.area, float_band: a.float_band, status: a.status,
          p: f ? f.p[h][String(amount)] : null, hours_since_checkin: f?.hours_since_checkin ?? null, hold_rate_30d: f?.hold_rate_30d ?? null };
      });
      rows = metric === "agents_live" ? rows.filter((r: any) => r.status === "live")
        : rows.filter((r: any) => r.p != null && r.p < AT_RISK).sort((a: any, b: any) => a.p - b.p);
      return { title: metric === "agents_live" ? "Agents live" : `Agents at risk for P${amount} at ${h}`,
        kind: metric === "agents_live" ? "observed" : "projected", total: rows.length,
        columns: ["agent", "city", "area", "float_band", "status", "p", "hours_since_checkin", "hold_rate_30d"], rows };
    }
    throw new ApiError(404, `Unknown metric '${metric}'.`);
  }

  if (path === "/alerts") {
    const status = q.get("status") ?? "active", sev = q.get("severity");
    const inCity = core.alerts.filter((a: any) => !city || alertAgentCity(a) === city);
    const counts: any = {};
    for (const a of inCity) counts[a.status] = (counts[a.status] ?? 0) + 1;
    const order: any = { critical: 0, high: 1, medium: 2 };
    const rows = inCity.filter((a: any) =>
      (status === "all" || (status === "active" ? a.status !== "resolved" : a.status === status)) && (!sev || a.severity === sev));
    rows.sort((a: any, b: any) => +(a.status === "resolved") - +(b.status === "resolved") || order[a.severity] - order[b.severity] || b.risk - a.risk);
    return { as_of: nowIso(), counts, alerts: rows.map(summary) };
  }
  if ((m = path.match(/^\/alerts\/(\d+)$/))) {
    const a = core.alerts.find((x: any) => x.id === Number(m![1]));
    if (!a || (city && alertAgentCity(a) !== city)) throw new ApiError(404, "Alert not found.");
    return a;
  }
  if (path === "/audit") {
    const rows = core.alerts.filter((a: any) => !me().user.scope_city || alertAgentCity(a) === me().user.scope_city)
      .flatMap((a: any) => a.events.map((e: any) => ({ ...e, alert_id: a.id, severity: a.severity, agent: { id: a.agent.id, name: a.agent.name, city: a.agent.city } })));
    rows.sort((x: any, y: any) => (x.ts < y.ts ? 1 : x.ts > y.ts ? -1 : y.id - x.id));
    return rows.slice(0, Number(q.get("limit") ?? 200));
  }
  if (path === "/model/performance") return core.model[q.get("run_id") ?? "default"] ?? core.model.default;
  if (path === "/impact") return core.impact[`${cityKey(city)}|${q.get("range") ?? "30d"}`];
  if (path === "/views") return views.filter((v) => v.user === getToken()).map(({ user: _u, ...v }) => v);
  if (path === "/embed/nearby") {
    const lat = Number(q.get("lat")), lng = Number(q.get("lng"));
    const near = fcAgents().map((a) => ({ a, d: km(lat, lng, a.lat, a.lng) })).sort((x, y) => x.d - y.d).slice(0, 8)
      .map(({ a, d }) => ({ id: a.id, name: a.name, area: a.area, km: Math.round(d * 10) / 10, tier: tier(a.p["1h"][String(amount)]) }));
    const order: any = { strong: 0, likely: 1, unsure: 2, unlikely: 3 };
    near.sort((x, y) => order[x.tier] - order[y.tier] || x.km - y.km);
    return { amount, agents: near.slice(0, 5) };
  }
  if (path.startsWith("/admin/")) {
    if (path !== "/admin/data-quality" && !can("admin")) throw new ApiError(403, "Your role cannot open this.");
    const key: any = { "/admin/data-quality": "data_quality", "/admin/users": "users", "/admin/data-sources": "data_sources",
      "/admin/api-keys": "api_keys", "/admin/tenants": "tenants", "/admin/access-log": "access_log" }[path];
    if (key) return core.admin[key];
  }
  throw new ApiError(501, STATIC);
}

async function post(path: string, method: string, body: any): Promise<any> {
  if (path === "/auth/demo-login") {
    if (!core.me[body.user_id]) throw new ApiError(404, "Unknown demo user.");
    return { token: body.user_id };
  }
  const who = me();
  if (path === "/sandbox/run") return sandboxRun(body);
  let m = path.match(/^\/alerts\/(\d+)\/transition$/);
  if (m) {
    if (!can("alerts:write")) throw new ApiError(403, "Your role cannot change alerts.");
    const a = core.alerts.find((x: any) => x.id === Number(m![1]));
    if (!a || (who.user.scope_city && a.agent.city !== who.user.scope_city)) throw new ApiError(404, "Alert not found.");
    const allowed: Record<string, string[]> = { open: ["actioned", "resolved"], actioned: ["resolved", "open"], resolved: ["open"] };
    if (!allowed[a.status]?.includes(body.to)) throw new ApiError(409, `Cannot move an alert from ${a.status} to ${body.to}.`);
    const ts = nowIso();
    a.events.push({ id: alertSeq++, ts, actor: who.user.name, from: a.status, to: body.to, note: body.note ?? "" });
    a.status = body.to;
    a.updated_at = ts;
    if (body.to === "actioned") a.actioned_by = who.user.name;
    return a;
  }
  if (path === "/alerts/generate") {
    if (!can("alerts:write")) throw new ApiError(403, "Your role cannot change alerts.");
    return { created: 0 };
  }
  if (path === "/views" && method === "POST") {
    const v = { id: viewSeq++, user: getToken(), name: body.name, path: body.path, filters: body.filters };
    views.push(v);
    return { id: v.id };
  }
  if ((m = path.match(/^\/views\/(\d+)$/)) && method === "DELETE") {
    const i = views.findIndex((v) => v.id === Number(m![1]) && v.user === getToken());
    if (i >= 0) views.splice(i, 1);
    return { ok: true };
  }
  throw new ApiError(501, STATIC);
}

export async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  if (!core) await loadCore();
  const u = new URL(path, "http://x");
  const method = (init.method ?? "GET").toUpperCase();
  let body: any = {};
  if (typeof init.body === "string") { try { body = JSON.parse(init.body); } catch {} }
  else if (init.body instanceof FormData) body = init.body;
  try {
    const res = method === "GET" ? await get(u.pathname, u.searchParams) : await post(u.pathname, method, body);
    return structuredClone(res) as T;
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && !path.startsWith("/auth")) {
      setToken(null);
      location.hash = "login";
    }
    throw e;
  }
}

export function downloadUrl(_path: string) {
  return "#export";
}

/** Same contract as the real hook. */
export function useApi<T = any>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!path) return;
    const id = ++seq.current;
    setLoading(true);
    try {
      const d = await api<T>(path);
      if (id === seq.current) { setData(d); setError(null); }
    } catch (e: any) {
      if (id === seq.current) setError(e.message ?? String(e));
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, [path]);
  useEffect(() => { load(); }, [load]);
  return { data, error, loading, reload: load };
}
