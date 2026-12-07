const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/**
 * Parse report dates such as "5th July 2026" or "28th  August 2026".
 * The year comes from the month column, because some rows carry typos
 * (for example "28th August 2027" in the August 2026 report).
 */
export function parseReportDate(raw: string, month: string): { date: string | null; mismatch: boolean } {
  const m = raw.trim().toLowerCase().match(/^(\d{1,2})(?:st|nd|rd|th)?\s*([a-z]+)\s+(\d{4})$/);
  if (!m) return { date: null, mismatch: true };
  const day = Number(m[1]);
  const mi = MONTHS.indexOf(m[2]);
  const [y, mo] = month.split('-').map(Number);
  if (mi < 0 || !y || !mo) return { date: null, mismatch: true };
  const mismatch = Number(m[3]) !== y || mi + 1 !== mo;
  const date = `${y}-${String(mo).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { date, mismatch };
}
