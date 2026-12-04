"use client";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { fmtInt, fmtPct } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useDrill } from "./drill";
import { KindBadge, SourceTip } from "./ui";

export type Kpi = { key: string; label: string; value: number; format: "int" | "pct"; kind: any; source: string; drill: string; prev?: number | null; note?: string };

export function KpiCard({ k, extra, accent }: { k: Kpi; extra?: Record<string, string | number | undefined>; accent?: boolean }) {
  const drill = useDrill();
  const val = k.format === "pct" ? fmtPct(k.value, 1) : fmtInt(k.value);
  let delta: React.ReactNode = null;
  if (k.prev != null && k.prev !== 0) {
    const d = k.format === "pct" ? (k.value - k.prev) * 100 : ((k.value - k.prev) / k.prev) * 100;
    const up = d >= 0;
    delta = (
      <span className={cn("inline-flex items-center gap-0.5 text-xs", up ? "text-soft" : "text-soft")}>
        {up ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
        {Math.abs(d).toFixed(1)}{k.format === "pct" ? " pts" : "%"} vs previous
      </span>
    );
  }
  return (
    <button
      onClick={() => drill({ metric: k.drill, extra })}
      className="group min-w-0 rounded-xl border border-line/60 bg-panel p-3.5 text-left transition-colors hover:border-sky/60 focus-visible:outline-2 focus-visible:outline-sky"
      aria-label={`${k.label}: ${val}. Open the underlying rows.`}
    >
      <div className="flex flex-col-reverse items-start gap-1.5 sm:flex-row sm:justify-between sm:gap-2">
        <span className="text-[11px] leading-tight font-bold tracking-wider text-orange-soft uppercase">{k.label}</span>
        <span className="flex shrink-0 items-center gap-1"><KindBadge kind={k.kind} /><SourceTip text={k.source} /></span>
      </div>
      <div className={cn("tabular mt-1.5 text-2xl sm:text-[28px] leading-none font-bold", accent && "text-orange-soft")}>{val}</div>
      <div className="mt-1.5 flex min-h-4 flex-wrap items-center gap-x-2 text-xs text-mute">
        {delta}
        {k.note && <span>{k.note}</span>}
        <span className="ml-auto text-[11px] text-mute opacity-0 group-hover:opacity-100">View rows →</span>
      </div>
    </button>
  );
}
