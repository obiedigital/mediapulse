const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Pula with thousand separators, e.g. P139,445 or P139,444.56 */
export function fmtP(n: number | null | undefined, dp = 0): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return 'n/a';
  const s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  return `${n < 0 ? '-' : ''}P${s}`;
}

export function fmtPSigned(n: number | null | undefined, dp = 0): string {
  if (n === null || n === undefined) return 'n/a';
  return `${n > 0 ? '+' : ''}${fmtP(n, dp)}`;
}

/** Compact Pula for axes: P150k */
export function fmtPk(n: number): string {
  if (Math.abs(n) >= 1000) return `P${Math.round(n / 1000).toLocaleString('en-US')}k`;
  return `P${Math.round(n)}`;
}

export function fmtPct(f: number | null | undefined, dp = 1): string {
  if (f === null || f === undefined || !Number.isFinite(f)) return 'n/a';
  return `${(f * 100).toFixed(dp)}%`;
}

export function fmtPctSigned(f: number | null | undefined, dp = 1): string {
  if (f === null || f === undefined || !Number.isFinite(f)) return 'n/a';
  return `${f > 0 ? '+' : ''}${(f * 100).toFixed(dp)}%`;
}

export function fmtMonth(m: string, long = false): string {
  const [y, mo] = m.split('-').map(Number);
  if (!y || !mo) return m;
  return `${(long ? MONTH_LONG : MONTH_SHORT)[mo - 1]} ${y}`;
}

function monthName(m: string): string {
  const mo = Number(m.split('-')[1]);
  return MONTH_SHORT[mo - 1] ?? m;
}

/** Axis label with a two-digit year, e.g. Oct ’25 */
export function fmtMonthShort(m: string): string {
  const [y] = m.split('-');
  return `${monthName(m)} ’${y.slice(2)}`;
}

export function fmtMonthRange(months: string[]): string {
  if (!months.length) return 'no months';
  if (months.length === 1) return fmtMonth(months[0]);
  const a = months[0], b = months[months.length - 1];
  return a.slice(0, 4) === b.slice(0, 4) ? `${monthName(a)} to ${fmtMonth(b)}` : `${fmtMonth(a)} to ${fmtMonth(b)}`;
}

export function fmtDate(iso: string | null): string {
  if (!iso) return 'n/a';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTH_SHORT[m - 1]} ${y}`;
}
