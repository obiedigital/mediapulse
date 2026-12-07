import { ReferenceArea } from 'recharts';
import type { MonthStatus } from '../data/types';
import { NO_REPORT } from '../data/types';
import { fmtMonthShort } from '../lib/format';

export const STATUS_LABEL: Record<Exclude<MonthStatus, 'reported'>, string> = {
  gap: NO_REPORT,
  invalid: 'Chart invalid',
};

/**
 * Shaded, labelled bands for months without data on a category month axis.
 * Return value is an array of ReferenceArea elements: call it inline as a
 * direct child of the Recharts chart.
 */
export function statusAreas(months: string[], status: (m: string) => MonthStatus, labelOf: (m: string) => string = fmtMonthShort) {
  const runs: { from: string; to: string; s: Exclude<MonthStatus, 'reported'> }[] = [];
  for (const m of months) {
    const s = status(m);
    if (s === 'reported') continue;
    const last = runs[runs.length - 1];
    const prevIdx = months.indexOf(m) - 1;
    if (last && last.s === s && months[prevIdx] === last.to) last.to = m;
    else runs.push({ from: m, to: m, s });
  }
  return runs.map((r) => (
    <ReferenceArea
      key={`${r.from}-${r.s}`}
      x1={labelOf(r.from)}
      x2={labelOf(r.to)}
      fill={r.s === 'gap' ? 'url(#obmi-hatch)' : '#F3F3F3'}
      fillOpacity={1}
      stroke="#BDBDBD"
      strokeDasharray="3 3"
      ifOverflow="extendDomain"
      label={{ value: STATUS_LABEL[r.s], position: 'center', angle: -90, fill: '#444', fontSize: 11 }}
    />
  ));
}

/** SVG pattern used by gap bands. Render once inside each chart. */
export function HatchDefs() {
  return (
    <defs>
      <pattern id="obmi-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="6" height="6" fill="#FAFAFA" />
        <line x1="0" y1="0" x2="0" y2="6" stroke="#D6D6D6" strokeWidth="2" />
      </pattern>
    </defs>
  );
}

/** Label position for an annotation: keep text inside the plot at the right edge. */
export function annotationPosition(month: string, months: string[]): 'top' | 'insideTopRight' {
  return months.indexOf(month) >= months.length - 2 ? 'insideTopRight' : 'top';
}

export function statusText(s: MonthStatus): string | null {
  return s === 'reported' ? null : STATUS_LABEL[s];
}

/** XAxis props for month category axes: angle labels when many months are shown. */
export function monthAxisProps(n: number) {
  return n > 8
    ? { interval: 0 as const, angle: -40, textAnchor: 'end' as const, height: 48, tick: { fontSize: 11, fill: '#404040' } }
    : { interval: 0 as const, tick: { fontSize: 12, fill: '#404040' } };
}
