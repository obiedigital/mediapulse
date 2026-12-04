"use client";
import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { Download, X } from "lucide-react";
import { createContext, useContext, useState } from "react";
import { useApi } from "@/lib/api";
import { EVENT_LABEL, fmtHours, fmtP, fmtTs } from "@/lib/format";
import { useSession } from "@/lib/session";
import { Button, DemoTag, ErrorBox, KindBadge, Spinner, Td, Th, TierDot } from "./ui";

type DrillReq = { metric: string; extra?: Record<string, string | number | undefined> };
const DrillCtx = createContext<(d: DrillReq) => void>(() => {});
export const useDrill = () => useContext(DrillCtx);

const HEAD: Record<string, string> = {
  ts: "Time", city: "City", area: "Area", amount: "Amount", customer_hash: "Customer (hashed)", routed_by: "Routed by",
  routed_agent: "Agent visited", routed_ok: "Paid out", engine_p: "Engine p", rule_agent: "Rule's pick", rule_ok: "Rule paid (sim.)",
  agent: "Agent", float_band: "Float band", status: "Status", p: "P(cash)", hours_since_checkin: "Since check-in",
  hold_rate_30d: "Hold success 30d", type: "Event", failed: "Failed", requests: "Requests", last_failed: "Last failure",
};

function cell(col: string, v: any) {
  if (v == null || v === "") return <span className="text-mute">–</span>;
  if (typeof v === "object" && "id" in v)
    return <Link className="text-sky hover:underline" href={`/agents/${v.id}`}>{v.name ?? v.id}</Link>;
  if (col === "ts" || col === "last_failed") return <span className="tabular whitespace-nowrap">{fmtTs(String(v))}</span>;
  if (col === "amount") return `P${v}`;
  if (col === "p" || col === "engine_p") return <span className="tabular inline-flex items-center gap-1.5"><TierDot p={v} size={8} />{fmtP(v)}</span>;
  if (col === "hold_rate_30d") return fmtP(v);
  if (col === "hours_since_checkin") return fmtHours(v);
  if (col === "type") return EVENT_LABEL[v] ?? v;
  if (typeof v === "boolean") return v ? <span className="text-good">Yes</span> : <span className="text-bad">No</span>;
  return String(v);
}

function toCsv(cols: string[], rows: any[]) {
  const esc = (v: any) => {
    const s = v == null ? "" : typeof v === "object" ? v.id ?? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return ["# DEMO DATA where the tenant is a demo tenant", cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
}

function DrillBody({ req }: { req: DrillReq }) {
  const { qs, me } = useSession();
  const { data, error } = useApi<any>(`/drill/${req.metric}?${qs({ limit: 500, ...req.extra })}`);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  const download = () => {
    const blob = new Blob([toCsv(data.columns, data.rows)], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `rekwano_${req.metric}.csv`;
    a.click();
  };
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Dialog.Title className="text-lg font-bold">{data.title}</Dialog.Title>
        <KindBadge kind={data.kind} />
        {me?.tenant.is_demo && <DemoTag />}
      </div>
      <div className="mb-3 flex items-center justify-between gap-2 text-sm text-soft">
        <span>{data.total.toLocaleString()} rows{data.rows.length < data.total ? `, showing the newest ${data.rows.length}` : ""}</span>
        <Button size="sm" variant="outline" onClick={download}><Download size={14} />CSV</Button>
      </div>
      <div className="max-h-[calc(100vh-180px)] overflow-auto rounded-lg border border-line/60">
        <table className="w-full text-[13px]">
          <thead><tr>{data.columns.map((c: string) => <Th key={c}>{HEAD[c] ?? c}</Th>)}</tr></thead>
          <tbody>
            {data.rows.map((r: any, i: number) => (
              <tr key={i} className="hover:bg-panel-2/60">{data.columns.map((c: string) => <Td key={c}>{cell(c, r[c])}</Td>)}</tr>
            ))}
          </tbody>
        </table>
        {!data.rows.length && <p className="p-4 text-soft">No rows for these filters.</p>}
      </div>
    </>
  );
}

export function DrillProvider({ children }: { children: React.ReactNode }) {
  const [req, setReq] = useState<DrillReq | null>(null);
  return (
    <DrillCtx.Provider value={setReq}>
      {children}
      <Dialog.Root open={!!req} onOpenChange={(o) => !o && setReq(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
          <Dialog.Content className="fixed inset-y-0 right-0 z-50 w-full max-w-4xl overflow-hidden border-l border-line bg-navy p-4 shadow-2xl sm:p-5" aria-describedby={undefined}>
            <Dialog.Close className="absolute top-4 right-4 text-soft hover:text-white" aria-label="Close"><X size={20} /></Dialog.Close>
            {req && <DrillBody req={req} />}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </DrillCtx.Provider>
  );
}
