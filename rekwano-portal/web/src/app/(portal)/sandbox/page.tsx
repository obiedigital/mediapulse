"use client";
/* Simulation sandbox: the original reKwano live simulation, now scored by the API (rekwano/sandbox.py). */
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Card, DemoTag, KindBadge, PageHeader, Seg } from "@/components/ui";
import { api } from "@/lib/api";
import { SERIES } from "@/lib/format";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const color = (p: number) => (p >= 0.75 ? "#1F9E6A" : p >= 0.6 ? "#6FBF8E" : p >= 0.4 ? "#8A9AA8" : "#F2661A");
const pad = (n: number) => String(n).padStart(2, "0");

export default function Sandbox() {
  const [city, setCity] = useState<"gab" | "fra">("gab");
  const [amt, setAmt] = useState(200);
  const [day, setDay] = useState(4);
  const [hour, setHour] = useState(15);
  const [payday, setPayday] = useState(true);
  const [live, setLive] = useState(false);
  const [r, setR] = useState<any>(null);
  const [sel, setSel] = useState<number | null>(null);
  const sid = useRef<string | null>(null);

  const run = useCallback(async (opts: { record?: boolean; live?: boolean; reset?: boolean; city?: string } = {}) => {
    const t = new Date();
    const res = await api<any>("/sandbox/run", { method: "POST", body: JSON.stringify({
      sid: sid.current, city: opts.city ?? city, amt, day, hour, payday, record: !!opts.record, live: !!opts.live, reset: !!opts.reset,
      clock: `${pad(t.getHours())}:${pad(t.getMinutes())}` }) });
    sid.current = res.sid;
    if (opts.live) { setAmt(res.ctx.amt); setDay(res.ctx.day); setHour(res.ctx.hour); setPayday(res.ctx.payday); setSel(res.top); }
    setR(res);
  }, [city, amt, day, hour, payday]);

  useEffect(() => { run(); /* rescore when a control changes */ }, [amt, day, hour, payday]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!live) return;
    run({ live: true });
    const id = setInterval(() => run({ live: true }), 1300);
    return () => clearInterval(id);
  }, [live]); // eslint-disable-line react-hooks/exhaustive-deps

  const switchCity = (c: "gab" | "fra") => { setCity(c); setSel(null); run({ city: c, reset: true }); };
  const stats = r?.stats ?? { n: 0, eng: 0, rule: 0, save: 0 };
  const series: { e: number; r: number }[] = r?.series ?? [];
  const roll = (key: "e" | "r") => series.map((_, i) => { const f = Math.max(0, i - 19); let s = 0; for (let j = f; j <= i; j++) s += series[j][key]; return (s / (i - f + 1)) * 100; });
  const top = r?.ranked?.[0];
  const selId = sel ?? r?.top;

  return (
    <>
      <PageHeader title="Simulation sandbox"
        sub="Training and demo mode. A customer asks for cash; the engine scores every nearby agent on its chance of holding that amount, ranks them, then learns from what happens. Twelve schematic agents per city."
        actions={<DemoTag className="h-7 px-2 text-xs" />} />
      <Card className="mb-4">
        <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
          <div><div className="eyebrow mb-1">City</div><Seg label="City" value={city} onChange={switchCity} options={[{ value: "gab", label: "Gaborone" }, { value: "fra", label: "Francistown" }]} /></div>
          <div><div className="eyebrow mb-1">Amount</div><Seg label="Amount" value={amt} onChange={setAmt} options={[100, 200, 500, 1000].map((a) => ({ value: a, label: `P${a}` }))} /></div>
          <div><div className="eyebrow mb-1">Day</div><Seg label="Day" value={day} onChange={setDay} options={DAYS.map((d, i) => ({ value: i, label: d }))} /></div>
          <div className="min-w-44"><div className="eyebrow mb-1">Time <span className="text-white">{pad(hour)}:00</span></div>
            <input type="range" min={7} max={20} value={hour} onChange={(e) => setHour(+e.target.value)} className="w-44 accent-orange" aria-label="Hour of day" /></div>
          <label className="flex items-center gap-2 pb-1.5 text-sm text-soft"><input type="checkbox" checked={payday} onChange={(e) => setPayday(e.target.checked)} className="h-4 w-4 accent-orange" />Month-end payday window</label>
          <Button onClick={() => run({ record: true })}>Run request</Button>
          <Button variant="outline" onClick={() => setLive((l) => !l)} aria-pressed={live} className={live ? "border-sky bg-sky text-navy hover:text-navy" : ""}>Live: {live ? "on" : "off"}</Button>
        </div>
      </Card>

      {r && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <Card title="Map · schematic, not to scale" kind="simulated">
            <svg viewBox="0 0 100 70" className="w-full rounded-lg bg-panel-2" role="img" aria-label="Schematic map of agents coloured by predicted chance of cash">
              <g stroke="#1E4A66" strokeWidth=".5" fill="none"><path d="M0 35 H100" /><path d="M50 0 V70" /><path d="M0 58 C30 50 60 62 100 48" /><path d="M0 12 C30 20 70 4 100 14" /><path d="M22 0 C26 25 18 45 24 70" /><path d="M78 0 C74 25 82 45 76 70" /></g>
              {top && (() => { const t = r.agents.find((a: any) => a.id === top.id); const o = r.city.origin; return <line x1={o.x} y1={o.y} x2={t.x} y2={t.y} stroke={SERIES.engine} strokeWidth=".6" strokeDasharray="1.5 1.2" />; })()}
              {r.agents.map((a: any) => {
                const rk = r.ranked.find((x: any) => x.id === a.id);
                return (
                  <g key={a.id} onClick={() => setSel(a.id)} className="cursor-pointer">
                    {rk.rank === 1 && <circle cx={a.x} cy={a.y} r={5.2} fill="none" stroke={SERIES.engine} strokeWidth=".6"><animate attributeName="r" values="4.4;6;4.4" dur="2s" repeatCount="indefinite" /></circle>}
                    <circle cx={a.x} cy={a.y} r={3} fill={color(rk.p)} stroke={selId === a.id ? "#fff" : "none"} strokeWidth=".5" />
                    <text x={a.x} y={a.y + 0.9} fontSize="2.6" fontWeight="700" textAnchor="middle" fill="#0E2F44">{rk.rank}</text>
                    <text x={a.x} y={a.y + 6.4} fontSize="2.3" textAnchor="middle" fill="#BFD3E0">{a.name}</text>
                  </g>
                );
              })}
              <circle cx={r.city.origin.x} cy={r.city.origin.y} r={2} fill="#fff" /><circle cx={r.city.origin.x} cy={r.city.origin.y} r={3.6} fill="none" stroke="#fff" strokeWidth=".4" />
              <text x={r.city.origin.x + 5.2} y={r.city.origin.y + 1} fontSize="2.8" fontWeight="700" fill="#fff">You</text>
            </svg>
            <p className="mt-2 text-xs text-mute">{r.city.note} Ring: top pick. Select an agent to see its drivers.</p>
          </Card>

          <Card title="Ranked agents · the engine's answer" kind="simulated">
            <div className="space-y-2">
              {r.ranked.slice(0, 6).map((s: any) => {
                const open = selId === s.id;
                return (
                  <div key={s.id} onClick={() => setSel(s.id)} className={`cursor-pointer rounded-lg border-2 bg-panel-2 p-2.5 ${open ? "border-orange-soft" : "border-transparent"}`}>
                    <div className="grid grid-cols-[28px_minmax(0,1fr)_80px] items-center gap-2">
                      <div className={`text-xl font-bold ${s.rank === 1 ? "text-orange-soft" : "text-mute"}`}>{s.rank}</div>
                      <div className="min-w-0">
                        <div className="truncate font-bold">{s.name} <span className="font-normal text-soft">· {s.area} · {s.km} km</span></div>
                        <div className="truncate text-xs text-soft">{s.drivers[1].detail} · {s.drivers[0].detail}</div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded bg-navy"><div className="h-full rounded transition-all" style={{ width: `${Math.round(s.p * 100)}%`, background: color(s.p) }} /></div>
                      </div>
                      <div className="text-right text-2xl font-bold">{Math.round(s.p * 100)}%<div className="text-[10px] font-normal text-soft">chance of P{r.ctx.amt}</div></div>
                    </div>
                    {open && (
                      <div className="mt-2 space-y-1 border-t border-line pt-2">
                        {s.drivers.map((d: any) => (
                          <div key={d.name} className="grid grid-cols-[130px_minmax(0,1fr)_48px] items-center gap-2 text-xs text-soft">
                            <span>{d.name}</span>
                            <div className="relative h-2 rounded bg-navy"><div className="absolute top-[-2px] left-1/2 h-3 border-l border-mute/60" />
                              <div className="absolute top-0 h-full rounded" style={{ [d.value >= 0 ? "left" : "right"]: "50%", width: `${Math.min(50, (Math.abs(d.value) / 1.6) * 50)}%`, background: d.value >= 0 ? SERIES.baseline : SERIES.engine }} /></div>
                            <b className="tabular text-right text-white">{d.value >= 0 ? "+" : ""}{d.value.toFixed(2)}</b>
                          </div>
                        ))}
                        <p className="pt-1 text-[11px] text-mute">Contributions to the score from agent history, check-in and context.</p>
                      </div>
                    )}
                  </div>
                );
              })}
              <div className="rounded-lg bg-panel-2 p-2.5 text-xs text-soft">
                A simple rule would send you to <b className="text-white">{r.rule != null ? r.ranked.find((x: any) => x.id === r.rule).name : "nobody"}</b>
                {r.rule != null && ` (${Math.round(r.rule_p * 100)}% by the engine's score)`}, because it only reads the newest &ldquo;cash&rdquo; check-in.
                {r.rule != null && r.rule !== r.top && ` The engine ranks it #${r.rule_rank}.`}
              </div>
            </div>
          </Card>
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[["Requests", stats.n, "simulated in this session"], ["Engine: right first time", stats.n ? `${Math.round((stats.eng / stats.n) * 100)}%` : "0%", "top pick had the cash"],
          ["Last check-in rule", stats.n ? `${Math.round((stats.rule / stats.n) * 100)}%` : "0%", "newest 'has cash' check-in"], ["Wasted trips avoided", stats.save, "rule failed, engine succeeded"]].map(([l, v, d]) => (
          <div key={l as string} className="rounded-xl border border-line/60 bg-panel p-3.5">
            <div className="flex items-center justify-between gap-1"><span className="text-[11px] font-bold tracking-wider text-orange-soft uppercase">{l}</span><KindBadge kind="simulated" /></div>
            <div className="tabular mt-1 text-3xl font-bold">{v}</div><div className="text-xs text-soft">{d}</div>
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card title="Learning curve · rolling 20 requests" kind="simulated">
          <svg viewBox="0 0 600 220" className="w-full" role="img" aria-label="Rolling accuracy of the engine and the last check-in rule">
            {[0, 25, 50, 75, 100].map((v) => { const y = 10 + 184 * (1 - v / 100); return <g key={v}><line x1={36} x2={600} y1={y} y2={y} stroke="#24506b" /><text x={30} y={y + 4} fontSize="11" fill="#8FA8BA" textAnchor="end">{v}%</text></g>; })}
            {series.length < 5 ? <text x={300} y={110} fontSize="14" fill="#BFD3E0" textAnchor="middle">Run at least 5 requests to draw the curve. Switch on Live.</text> : (
              (["r", "e"] as const).map((k) => {
                const arr = roll(k), n = arr.length;
                const d = arr.map((v, i) => `${i ? "L" : "M"}${(36 + 554 * (i / (n - 1))).toFixed(1)} ${(10 + 184 * (1 - v / 100)).toFixed(1)}`).join(" ");
                return <path key={k} d={d} fill="none" stroke={k === "e" ? SERIES.engine : SERIES.baseline} strokeWidth={2} strokeDasharray={k === "r" ? "6 4" : undefined} />;
              })
            )}
          </svg>
          <div className="mt-1 flex flex-wrap gap-4 text-xs text-soft"><span style={{ color: SERIES.engine }}>━</span> Engine <span style={{ color: SERIES.baseline }}>╍</span> Last check-in rule <span className="text-mute">Each hold outcome updates the agent&apos;s history.</span></div>
        </Card>
        <Card title="Event feed" kind="simulated">
          <div className="max-h-64 overflow-auto text-[13px]">
            {!r?.log?.length && <p className="text-soft">No requests yet. Press Run request, then see the outcome here.</p>}
            {r?.log?.map((e: any, i: number) => (
              <div key={i} className="flex gap-2 border-b border-line/60 py-1.5">
                <span className="min-w-11 text-mute">{e.ts}</span>
                <span>P{e.amount} request. Engine picked <b>{e.engine}</b> ({Math.round(e.engine_p * 100)}%): <span className={e.engine_ok ? "font-bold text-good" : "font-bold text-bad"}>{e.engine_ok ? "cash paid" : "no cash"}</span>.{" "}
                  {e.rule ? <>Rule picked {e.rule}: <span className={e.rule_ok ? "font-bold text-good" : "font-bold text-bad"}>{e.rule_ok ? "cash paid" : "no cash"}</span>.</> : "Rule found no recent 'cash' check-in."}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
      <p className="mt-4 text-xs text-mute">Demo data only. Agents, locations, stock levels and outcomes are generated for this simulation. Percentages here describe the simulation and are not reKwano results. Measured accuracy comes from the backtest on real app logs.</p>
    </>
  );
}
