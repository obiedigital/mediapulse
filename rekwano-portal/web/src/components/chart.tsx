"use client";
/* Shared chart pieces: recessive axes/grid, one tooltip style, legends with text-ink labels. */
export const AXIS = { stroke: "#24506B", tick: { fill: "#8FA8BA", fontSize: 11 }, tickLine: false, axisLine: false } as const;
export const GRID = { stroke: "#24506B", strokeDasharray: "0", vertical: false } as const;

export function ChartTip({ active, payload, label, fmt = (v: any) => v, labelFmt = (l: any) => l }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-line bg-navy-2 px-2.5 py-2 text-xs shadow-lg">
      <div className="mb-1 font-bold text-white">{labelFmt(label)}</div>
      {payload.map((p: any) => (
        <div key={p.dataKey} className="flex items-center gap-2 text-soft">
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: p.color || p.stroke || p.fill }} />
          <span>{p.name}</span>
          <span className="tabular ml-auto pl-3 font-bold text-white">{fmt(p.value, p)}</span>
        </div>
      ))}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-soft">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4" style={{ background: i.dashed ? "transparent" : i.color, borderTop: i.dashed ? `2px dashed ${i.color}` : undefined }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}
