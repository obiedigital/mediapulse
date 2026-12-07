import type { TooltipProps } from 'recharts';
import { fmtP, fmtPct } from '../lib/format';

/** Tooltip with exact values (two decimals for Pula). */
export function ChartTooltip({ active, payload, label, percent, labelFormatter }: TooltipProps<number, string> & { percent?: boolean; labelFormatter?: (l: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-neutral-200 bg-white px-3 py-2 text-xs shadow-sm">
      <p className="mb-1 font-semibold text-ink">{labelFormatter ? labelFormatter(String(label)) : label}</p>
      {payload.map((p) => {
        const v = p.value as unknown;
        const text = Array.isArray(v)
          ? `${fmtP(v[0] as number, 2)} to ${fmtP(v[1] as number, 2)}`
          : percent ? fmtPct(v as number, 1) : fmtP(v as number, 2);
        return (
          <p key={String(p.dataKey) + String(p.name)} className="flex items-center gap-2 tabular">
            <span className="inline-block h-2 w-2 rounded-sm" style={{ background: (p.color as string) ?? (p.payload?.fill as string) }} aria-hidden="true" />
            <span className="text-neutral-700">{p.name}:</span>
            <span className="font-medium text-ink">{text}</span>
          </p>
        );
      })}
    </div>
  );
}
