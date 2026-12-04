"use client";
import { useRef, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Scatter, ComposedChart, Tooltip, XAxis, YAxis, ReferenceLine } from "recharts";
import { Upload } from "lucide-react";
import { AXIS, ChartTip, GRID, Legend } from "@/components/chart";
import { Button, Card, ErrorBox, KindBadge, PageHeader, Spinner, Stat, Td, Th } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { SERIES, fmtDate, fmtInt, fmtPct, fmtTs } from "@/lib/format";
import { useSession } from "@/lib/session";

function UploadForm({ onDone }: { onDone: (id: number) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState<"" | "measured" | "simulated">("");
  const [version, setVersion] = useState("backtest");
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const f = file.current?.files?.[0];
    if (!f || !source) return setErr("Choose a CSV and say whether it is measured or simulated.");
    const fd = new FormData();
    fd.append("file", f); fd.append("source", source); fd.append("version", version); fd.append("notes", notes);
    setBusy(true); setErr(null);
    try { const r = await api<any>("/model/backtest", { method: "POST", body: fd }); onDone(r.id); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="grid gap-2 text-sm">
      <p className="text-xs text-soft">Columns: <code>ts, y, p_engine, p_baseline</code> (optional <code>agent_id, amount</code>). This is the output of <code>rekwano_backtest.py</code>.</p>
      <input ref={file} type="file" accept=".csv,text/csv" aria-label="Backtest CSV" className="text-xs file:mr-2 file:rounded file:border-0 file:bg-teal file:px-2 file:py-1 file:text-white" />
      <div className="flex flex-wrap gap-2">
        <input value={version} onChange={(e) => setVersion(e.target.value)} maxLength={20} aria-label="Run label" placeholder="Run label" className="h-8 w-36 rounded-lg border border-line bg-navy px-2" />
        <select value={source} onChange={(e) => setSource(e.target.value as any)} aria-label="Data source" className="h-8 rounded-lg border border-line bg-navy px-2">
          <option value="">Data source…</option>
          <option value="measured">Measured (real app logs)</option>
          <option value="simulated">Simulated (demo or synthetic)</option>
        </select>
      </div>
      <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (period, data source)" aria-label="Notes" className="h-8 rounded-lg border border-line bg-navy px-2" />
      <Button type="submit" size="sm" disabled={busy}><Upload size={14} />{busy ? "Uploading…" : "Upload backtest"}</Button>
      {err && <ErrorBox error={err} />}
    </form>
  );
}

export default function ModelPerformance() {
  const { can } = useSession();
  const [runId, setRunId] = useState<number | null>(null);
  const { data, error, reload } = useApi<any>(`/model/performance${runId ? `?run_id=${runId}` : ""}`);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  const run = data.run;
  const s = run?.summary;
  const kind = s?.source === "measured" ? "measured" : "simulated";
  const measured = data.runs.filter((r: any) => r.source === "measured").length;

  const retrain = async () => {
    setBusy("retrain"); setMsg(null);
    try { const r = await api<any>("/model/retrain", { method: "POST" }); setMsg(`Trained and deployed ${r.version}.`); setRunId(r.id); reload(); }
    catch (e: any) { setMsg(e.message); } finally { setBusy(null); }
  };
  const deploy = async (id: number) => {
    setBusy("deploy");
    try { await api(`/model/runs/${id}/deploy`, { method: "POST" }); reload(); } finally { setBusy(null); }
  };

  return (
    <>
      <PageHeader title="Model performance"
        sub={<>Engine against the &ldquo;last check-in&rdquo; rule on held-out, later data (time split). {measured} measured run{measured === 1 ? "" : "s"}, {data.runs.length - measured} simulated. Simulated accuracy is never a reKwano result.</>}
        actions={can("model:write") && <Button onClick={retrain} disabled={!!busy}>{busy === "retrain" ? "Retraining…" : "Retrain on logged holds"}</Button>} />
      {msg && <div className="mb-3 rounded-lg border border-sky/40 bg-teal/20 p-2.5 text-sm">{msg}</div>}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          {s && (
            <div className={`rounded-xl border p-4 ${kind === "measured" ? "border-good/50 bg-good/5" : "border-orange-soft/60 bg-orange/5"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold">{s.version}</h2><KindBadge kind={kind} />
                {s.deployed && <span className="rounded bg-teal px-1.5 text-[10px] font-bold tracking-wider uppercase">Deployed</span>}
                <span className="text-xs text-soft">{s.kind === "import" ? "Imported CSV" : "Training run"} · {fmtTs(s.ts)}</span>
              </div>
              {kind === "simulated" && <p className="mt-1 text-xs text-orange-soft">Simulated on demo data. Do not quote these figures as reKwano results; measured figures come from a backtest on real app logs.</p>}
              <p className="mt-1 text-sm text-soft">{s.notes}</p>
              <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-5">
                <Stat label="Engine accuracy" value={<span style={{ color: SERIES.engine }}>{fmtPct(s.accuracy, 1)}</span>} />
                <Stat label="Rule accuracy" value={<span style={{ color: SERIES.baseline }}>{fmtPct(s.baseline_accuracy, 1)}</span>} />
                <Stat label="Lift" value={`${((s.accuracy - s.baseline_accuracy) * 100).toFixed(1)} pts`} />
                <Stat label="Brier (engine)" value={s.brier?.toFixed(3) ?? "–"} sub="lower is better" />
                <Stat label="Test rows" value={fmtInt(s.n_test)} sub={s.test_from ? `${fmtDate(s.test_from.slice(0, 10))} to ${fmtDate(s.test_to.slice(0, 10))}` : ""} />
              </div>
            </div>
          )}

          {run?.rolling && (
            <div className="grid gap-4 lg:grid-cols-2">
              <Card title="Rolling accuracy (3-day)" kind={kind} source="Accuracy at a 0.5 threshold on the test window, engine vs last check-in rule.">
                <div className="h-56">
                  <ResponsiveContainer>
                    <LineChart data={run.rolling} margin={{ left: -10, right: 8, top: 4 }}>
                      <CartesianGrid {...GRID} />
                      <XAxis dataKey="date" {...AXIS} tickFormatter={fmtDate} minTickGap={24} />
                      <YAxis {...AXIS} width={48} domain={[0.3, 0.9]} tickFormatter={(v) => fmtPct(v)} />
                      <Tooltip content={<ChartTip fmt={(v: number) => fmtPct(v, 1)} labelFmt={fmtDate} />} />
                      <Line isAnimationActive={false} dataKey="engine" name="Engine" stroke={SERIES.engine} strokeWidth={2} dot={false} />
                      <Line isAnimationActive={false} dataKey="baseline" name="Last check-in rule" stroke={SERIES.baseline} strokeWidth={2} dot={false} strokeDasharray="5 3" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <Legend items={[{ label: "Engine", color: SERIES.engine }, { label: "Last check-in rule", color: SERIES.baseline, dashed: true }]} />
              </Card>
              <Card title="Calibration" kind={kind} source="Predicted probability (bin mean) against the observed share that had cash. On the diagonal = calibrated.">
                <div className="h-56">
                  <ResponsiveContainer>
                    <ComposedChart data={run.calibration} margin={{ left: -10, right: 8, top: 4 }}>
                      <CartesianGrid {...GRID} vertical />
                      <XAxis type="number" dataKey="predicted" domain={[0, 1]} {...AXIS} tickFormatter={(v) => fmtPct(v)} />
                      <YAxis type="number" dataKey="observed" domain={[0, 1]} {...AXIS} width={48} tickFormatter={(v) => fmtPct(v)} />
                      <ReferenceLine segment={[{ x: 0, y: 0 }, { x: 1, y: 1 }]} stroke="#8FA8BA" strokeDasharray="4 4" />
                      <Tooltip content={({ active, payload }: any) => active && payload?.length ? (
                        <div className="rounded-md border border-line bg-navy-2 px-2.5 py-2 text-xs">Predicted {fmtPct(payload[0].payload.predicted, 1)} · observed {fmtPct(payload[0].payload.observed, 1)} · {fmtInt(payload[0].payload.n)} rows</div>) : null} />
                      <Line isAnimationActive={false} dataKey="observed" stroke={SERIES.engine} strokeWidth={2} dot={{ r: 4, fill: SERIES.engine, stroke: "#173F59", strokeWidth: 2 }} name="Engine" />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
                <Legend items={[{ label: "Engine (bins of 10%)", color: SERIES.engine }, { label: "Perfect calibration", color: "#8FA8BA", dashed: true }]} />
              </Card>
            </div>
          )}

          {run?.engine && (
            <div className="grid gap-4 lg:grid-cols-2">
              <Card title="Precision and recall at 0.5" kind={kind} source="'No cash' is the class ops acts on: precision = of agents flagged as no cash, how many were; recall = of agents without cash, how many were flagged.">
                <table className="w-full text-[13px]">
                  <thead><tr><Th></Th><Th right>Engine</Th><Th right>Rule</Th></tr></thead>
                  <tbody>
                    {[["Accuracy", "accuracy"], ["Precision, has cash", "precision"], ["Recall, has cash", "recall"], ["Precision, no cash", "precision_no_cash"], ["Recall, no cash", "recall_no_cash"], ["F1, has cash", "f1"]].map(([l, k]) => (
                      <tr key={k}><Td>{l}</Td><Td right className="font-bold">{fmtPct(run.engine[k], 1)}</Td><Td right>{fmtPct(run.baseline[k], 1)}</Td></tr>
                    ))}
                    <tr><Td>Brier score</Td><Td right className="font-bold">{run.engine.brier.toFixed(3)}</Td><Td right>{run.baseline.brier.toFixed(3)}</Td></tr>
                  </tbody>
                </table>
              </Card>
              <Card title="Threshold trade-off · no-cash class" kind={kind} source="Flag an agent as 'no cash' when p(cash) is below the threshold.">
                <div className="h-52">
                  <ResponsiveContainer>
                    <LineChart data={run.thresholds} margin={{ left: -10, right: 8, top: 4 }}>
                      <CartesianGrid {...GRID} />
                      <XAxis dataKey="threshold" {...AXIS} tickFormatter={(v) => v.toFixed(1)} />
                      <YAxis {...AXIS} width={48} domain={[0, 1]} tickFormatter={(v) => fmtPct(v)} />
                      <Tooltip content={<ChartTip fmt={(v: number) => fmtPct(v, 1)} labelFmt={(l: number) => `Threshold ${l}`} />} />
                      <Line isAnimationActive={false} dataKey="precision_no_cash" name="Precision" stroke={SERIES.engine} strokeWidth={2} dot={false} />
                      <Line isAnimationActive={false} dataKey="recall_no_cash" name="Recall" stroke={SERIES.baseline} strokeWidth={2} dot={false} strokeDasharray="5 3" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <Legend items={[{ label: "Precision", color: SERIES.engine }, { label: "Recall", color: SERIES.baseline, dashed: true }]} />
              </Card>
            </div>
          )}

          <Card title={`Drift checks · deployed ${data.drift.reference_version ?? ""}`} kind="observed" source="Population stability index (PSI) of live prediction features over the last 7 days against the training data. Over 0.1 = watch, over 0.25 = alert.">
            <ul className="mb-3 space-y-1 text-sm">
              {data.drift.flags.map((f: any, i: number) => (
                <li key={i} className={f.level === "alert" ? "text-bad" : f.level === "watch" ? "text-orange-soft" : "text-soft"}>
                  <b className="uppercase text-[11px] tracking-wider">{f.level}</b> · {f.message}
                </li>
              ))}
            </ul>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {data.drift.features.map((f: any) => (
                <div key={f.feature} className="rounded-lg bg-panel-2 p-2 text-xs">
                  <div className="truncate text-mute" title={f.feature}>{f.feature}</div>
                  <div className={`tabular text-base font-bold ${f.level === "alert" ? "text-bad" : f.level === "watch" ? "text-orange-soft" : ""}`}>{f.psi.toFixed(3)}{f.level === "seasonal" && <span className="ml-1 text-[10px] font-normal text-mute">seasonal</span>}</div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Runs and retrain history">
            <ul className="space-y-1.5">
              {[...data.runs].reverse().map((r: any) => (
                <li key={r.id}>
                  <button onClick={() => setRunId(r.id)} className={`w-full rounded-lg border p-2 text-left text-sm ${s?.id === r.id ? "border-orange bg-panel-2" : "border-line/60 hover:border-sky/60"}`}>
                    <div className="flex items-center gap-2"><b>{r.version}</b><KindBadge kind={r.source === "measured" ? "measured" : "simulated"} />{r.deployed && <span className="text-[10px] font-bold text-sky uppercase">deployed</span>}</div>
                    <div className="text-xs text-soft">{fmtTs(r.ts)} · engine {fmtPct(r.accuracy, 1)} vs rule {fmtPct(r.baseline_accuracy, 1)} · n={fmtInt(r.n_test)}</div>
                  </button>
                  {can("model:write") && r.kind === "training" && !r.deployed && s?.id === r.id && (
                    <Button size="sm" variant="outline" className="mt-1" onClick={() => deploy(r.id)} disabled={!!busy}>Deploy {r.version}</Button>
                  )}
                </li>
              ))}
            </ul>
          </Card>
          {can("model:write") && <Card title="Upload backtest CSV"><UploadForm onDone={(id) => { setRunId(id); reload(); }} /></Card>}
        </div>
      </div>
    </>
  );
}
