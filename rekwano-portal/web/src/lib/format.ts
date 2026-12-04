export const fmtInt = (n: number | null | undefined) => (n == null ? "–" : Math.round(n).toLocaleString("en-GB"));
export const fmtPct = (n: number | null | undefined, d = 0) => (n == null ? "–" : `${(n * 100).toFixed(d)}%`);
export const fmtP = (n: number | null | undefined) => (n == null ? "–" : `${Math.round(n * 100)}%`);
export const fmtTs = (s: string | null | undefined) => (s ? s.replace("T", " ").slice(0, 16) : "–");
export const fmtDate = (s: string) => {
  const d = new Date(s + (s.length === 10 ? "T00:00:00" : ""));
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};
export const fmtHours = (h: number | null | undefined) =>
  h == null ? "–" : h >= 72 ? "72 h+" : h < 1 ? `${Math.round(h * 60)} min` : `${h.toFixed(1)} h`;

export type Tier = "strong" | "likely" | "unsure" | "unlikely";
export const tierOf = (p: number): Tier => (p >= 0.75 ? "strong" : p >= 0.6 ? "likely" : p >= 0.4 ? "unsure" : "unlikely");
/* Ordinal status scale: green (good) through neutral grey to orange (at risk).
   Always shown with a text label; at-risk markers are also larger on the map. */
export const TIER: Record<Tier, { label: string; color: string; desc: string }> = {
  strong: { label: "Strong", color: "#1F9E6A", desc: "75% or more" },
  likely: { label: "Likely", color: "#6FBF8E", desc: "60–75%" },
  unsure: { label: "Unsure", color: "#8A9AA8", desc: "40–60%" },
  unlikely: { label: "Unlikely", color: "#F2661A", desc: "under 40%" },
};
export const SERIES = { engine: "#F2661A", baseline: "#3FA7D6" };
export const AMOUNTS = [100, 200, 500, 1000] as const;
export const ACTION_LABEL: Record<string, string> = {
  float_topup: "Float top-up",
  rebalance: "Rebalance or redirect",
  notify_agent: "Notify agent",
};
export const EVENT_LABEL: Record<string, string> = {
  checkin_cash: "Check-in: cash",
  checkin_no_cash: "Check-in: no cash",
  hold_completed: "Hold completed",
  hold_failed: "Hold failed",
};
