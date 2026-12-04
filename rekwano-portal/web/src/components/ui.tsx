"use client";
import * as Tooltip from "@radix-ui/react-tooltip";
import { Info, Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

export function Card({ className, children, title, actions, kind, source }: {
  className?: string; children: React.ReactNode; title?: React.ReactNode; actions?: React.ReactNode;
  kind?: Kind; source?: string;
}) {
  return (
    <section className={cn("min-w-0 overflow-x-auto rounded-xl border border-line/60 bg-panel p-3 sm:p-4", className)}>
      {(title || actions) && (
        <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {title && <h2 className="eyebrow truncate">{title}</h2>}
            {kind && <KindBadge kind={kind} />}
            {source && <SourceTip text={source} />}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function Button({ className, variant = "primary", size = "md", ...p }:
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "outline" | "danger"; size?: "sm" | "md" }) {
  return (
    <button
      {...p}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-lg font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky",
        size === "sm" ? "h-8 px-3 text-xs" : "h-9 px-4 text-sm",
        variant === "primary" && "bg-orange text-white hover:bg-[#d9560f]",
        variant === "ghost" && "text-soft hover:bg-panel-2 hover:text-white",
        variant === "outline" && "border border-line text-soft hover:border-sky hover:text-white",
        variant === "danger" && "border border-bad/60 text-bad hover:bg-bad/10",
        className,
      )}
    />
  );
}

export function Seg<T extends string | number>({ value, options, onChange, label, size = "md" }: {
  value: T; options: { value: T; label: string; disabled?: boolean }[]; onChange: (v: T) => void; label: string; size?: "sm" | "md";
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex max-w-full shrink-0 overflow-x-auto rounded-lg bg-navy p-0.5 [scrollbar-width:none]">
      {options.map((o) => (
        <button
          key={String(o.value)}
          role="radio"
          aria-checked={o.value === value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-md font-bold whitespace-nowrap transition-colors disabled:opacity-40",
            size === "sm" ? "px-2 py-1 text-xs" : "px-2.5 py-1.5 text-xs sm:text-[13px]",
            o.value === value ? "bg-orange text-white" : "text-soft hover:text-white",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export type Kind = "observed" | "simulated" | "projected" | "measured";
const KIND_STYLE: Record<Kind, string> = {
  observed: "border-sky/70 text-sky",
  measured: "border-good/70 text-good",
  simulated: "border-orange-soft/80 text-orange-soft",
  projected: "border-dashed border-soft/70 text-soft",
};
const KIND_HELP: Record<Kind, string> = {
  observed: "Observed: counted from logged events.",
  measured: "Measured: computed from real app logs.",
  simulated: "Simulated: a counterfactual or demo simulation, not a measured result.",
  projected: "Projected: a model forecast or an estimate built on stated assumptions.",
};
export function KindBadge({ kind }: { kind: Kind }) {
  return (
    <Tip text={KIND_HELP[kind]}>
      <span className={cn("inline-flex h-5 shrink-0 items-center rounded border px-1.5 text-[10px] font-bold tracking-wider uppercase", KIND_STYLE[kind])}>
        {kind}
      </span>
    </Tip>
  );
}

export function DemoTag({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex h-5 items-center rounded bg-[#FBE1D2] px-1.5 text-[10px] font-bold tracking-wider text-[#8A3208]", className)}>
      DEMO DATA
    </span>
  );
}

export function Tip({ text, children }: { text: React.ReactNode; children: React.ReactNode }) {
  return (
    <Tooltip.Root delayDuration={150}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content sideOffset={6} className="z-[100] max-w-xs rounded-md border border-line bg-navy-2 px-2.5 py-1.5 text-xs text-soft shadow-lg">
          {text}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function SourceTip({ text }: { text: string }) {
  return (
    <Tip text={<><b className="text-white">Source.</b> {text}</>}>
      <button aria-label={`Source: ${text}`} className="text-mute hover:text-white"><Info size={13} /></button>
    </Tip>
  );
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return <div className="flex items-center gap-2 p-6 text-soft"><Loader2 className="animate-spin" size={16} />{label}</div>;
}

export function ErrorBox({ error }: { error: string }) {
  return <div className="rounded-lg border border-bad/50 bg-bad/10 p-3 text-sm text-bad">{error}</div>;
}

export function PageHeader({ title, sub, actions }: { title: string; sub?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-bold sm:text-2xl">{title}</h1>
        {sub && <p className="mt-1 max-w-3xl text-sm text-soft">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] font-bold tracking-wider text-mute uppercase">{label}</div>
      <div className="tabular mt-0.5 text-lg font-bold">{value}</div>
      {sub && <div className="text-xs text-soft">{sub}</div>}
    </div>
  );
}

export function TierDot({ p, size = 10 }: { p: number; size?: number }) {
  const t = p >= 0.75 ? "#1F9E6A" : p >= 0.6 ? "#6FBF8E" : p >= 0.4 ? "#8A9AA8" : "#F2661A";
  return <span aria-hidden className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: t }} />;
}

export function SevBadge({ s }: { s: string }) {
  const c = s === "critical" ? "bg-orange text-white" : s === "high" ? "bg-orange/25 text-orange-soft border border-orange/60" : "border border-line text-soft";
  return <span className={cn("inline-flex h-5 items-center rounded px-1.5 text-[10px] font-bold tracking-wider uppercase", c)}>{s}</span>;
}

export function StatusBadge({ s }: { s: string }) {
  const c = s === "open" ? "border-orange-soft text-orange-soft" : s === "actioned" ? "border-sky text-sky" : "border-good/70 text-good";
  return <span className={cn("inline-flex h-5 items-center rounded border px-1.5 text-[10px] font-bold tracking-wider uppercase", c)}>{s}</span>;
}

export function Th({ children, className, right }: { children?: React.ReactNode; className?: string; right?: boolean }) {
  return <th className={cn("sticky top-0 z-[1] bg-panel-2 px-2 py-2 text-left text-[11px] font-bold tracking-wider whitespace-nowrap text-mute uppercase", right && "text-right", className)}>{children}</th>;
}
export function Td({ children, className, right }: { children?: React.ReactNode; className?: string; right?: boolean }) {
  return <td className={cn("border-t border-line/50 px-2 py-1.5 align-middle", right && "tabular text-right", className)}>{children}</td>;
}
