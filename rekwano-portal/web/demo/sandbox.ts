/* TypeScript port of api/rekwano/sandbox.py (itself a port of the original single-file
   simulation). Same Mulberry32 generator and seed, so runs replay identically. DEMO DATA. */
type Agent = { id: number; name: string; area: string; x: number; y: number; stock: number; float: number;
  ok: number; fail: number; cok: number; cfail: number; ck: { age: number; cash: boolean } | null };
export type Ctx = { amt: number; day: number; hour: number; payday: boolean };

function mulberry32(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CITY: Record<string, { name: string; origin: { x: number; y: number; label: string }; note: string; agents: [string, string, number, number, number, number][] }> = {
  gab: { name: "Gaborone", origin: { x: 47, y: 41, label: "You" }, note: "Twelve demo agents across Gaborone. Distances are indicative.",
    agents: [["Main Mall", "CBD", 46, 30, .82, 12], ["Block 8", "Block 8", 64, 22, .78, 9], ["Broadhurst", "Broadhurst", 58, 12, .55, 6],
      ["Phase 2", "Phase 2", 30, 22, .7, 8], ["Village", "Gaborone Village", 70, 38, .48, 5], ["Block 6", "Block 6", 56, 48, .88, 14],
      ["Gaborone West", "Gaborone West", 20, 40, .62, 7], ["Tlokweng", "Tlokweng", 86, 34, .5, 5], ["Mogoditshane", "Mogoditshane", 12, 24, .74, 8],
      ["Phakalane", "Phakalane", 74, 6, .66, 6], ["Extension 12", "Extension 12", 40, 52, .4, 4], ["Game City", "Game City", 38, 10, .9, 16]] },
  fra: { name: "Francistown", origin: { x: 46, y: 40, label: "You" }, note: "Twelve demo agents across Francistown. Distances are indicative.",
    agents: [["Blue Town", "Blue Town", 54, 28, .8, 11], ["Monarch", "Monarch", 68, 40, .7, 8], ["Satellite", "Satellite", 34, 24, .58, 6],
      ["Area W", "Area W", 24, 40, .74, 8], ["Somerset", "Somerset East", 64, 14, .6, 6], ["Phase 4", "Phase 4", 42, 50, .46, 4],
      ["Tati Siding", "Tati Siding", 84, 22, .42, 4], ["Donga", "Donga", 14, 26, .52, 5], ["Gerald Estates", "Gerald Estates", 76, 52, .66, 6],
      ["Nyangabgwe", "Nyangabgwe", 26, 12, .84, 13], ["Aerodrome", "Aerodrome", 56, 8, .9, 15], ["Tonota Road", "Tonota Road", 10, 50, .38, 3]] },
};
const BIAS = 0.55;
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const peak = (h: number) => (h >= 12 && h <= 14) || h >= 17;
const fmtAge = (m: number) => (m < 60 ? `${m} min` : `${Math.round(m / 6) / 10} h`);

function trueP(a: Agent, c: Ctx) {
  let p = a.stock - (c.payday ? 0.2 : 0) - (peak(c.hour) ? 0.12 : 0);
  p -= c.amt >= 500 ? 0.1 * (10 / a.float) : 0;
  p -= c.amt >= 1000 ? 0.12 * (10 / a.float) : 0;
  if (c.day >= 5) p -= 0.05;
  return Math.max(0.04, Math.min(0.97, p));
}

function features(a: Agent, c: Ctx): [string, number, string][] {
  const h = (a.ok + 0.4 * a.cok + 0.5) / (a.ok + a.fail + 0.4 * (a.cok + a.cfail) + 1);
  const hist = Math.log(h / (1 - h));
  const ck = a.ck ? (a.ck.cash ? 1 : -1) * Math.exp(-a.ck.age / 120) : 0;
  const ckTxt = a.ck ? `${a.ck.cash ? '"Cash" ' : '"No cash" '}${fmtAge(a.ck.age)} ago` : "No check-in today";
  return [
    ["Hold history", hist * 1.5, `${a.ok} of ${a.ok + a.fail} holds completed`],
    ["Last check-in", ck * 1.1, ckTxt],
    ["Payday window", c.payday ? -0.7 : 0, c.payday ? "Month-end drains cash" : "Normal week"],
    ["Time of day", peak(c.hour) ? -0.45 : 0.1, peak(c.hour) ? "Lunch or evening rush" : "Quieter hour"],
    ["Amount vs float", -(c.amt / 100) * (0.18 / Math.max(0.5, a.float / 6)), `P${c.amt} against typical float`],
  ];
}

function score(a: Agent, c: Ctx): [number, [string, number, string][]] {
  const f = features(a, c);
  const z = BIAS + f.reduce((s, x) => s + x[1], 0);
  return [1 / (1 + Math.exp(-z)), f];
}

class Sandbox {
  city = "gab";
  rng = mulberry32(20261204);
  agents: Agent[] = [];
  stats = { n: 0, eng: 0, rule: 0, save: 0 };
  series: { e: number; r: number }[] = [];
  log: any[] = [];
  constructor(city: string) { this.reset(city); }

  reset(city: string) {
    this.city = CITY[city] ? city : "gab";
    this.agents = CITY[this.city].agents.map((a, i) => ({ id: i, name: a[0], area: a[1], x: a[2], y: a[3], stock: a[4], float: a[5],
      ok: 2, fail: 1, cok: 0, cfail: 0, ck: null }));
    this.stats = { n: 0, eng: 0, rule: 0, save: 0 };
    this.series = [];
    this.log = [];
  }

  private checkins() {
    const R = this.rng;
    for (const a of this.agents) {
      if (R() < 0.15) { a.ck = null; continue; }
      const age = Math.round(5 + R() * R() * 600);
      const pThen = Math.max(0.05, Math.min(0.95, a.stock - (R() < 0.5 ? 0.15 : 0)));
      a.ck = { age, cash: R() < pThen };
    }
  }

  dist(a: Agent) {
    const o = CITY[this.city].origin;
    return Math.round(Math.hypot(a.x - o.x, a.y - o.y) * 0.28 * 10) / 10;
  }

  live(): Ctx {
    const R = this.rng;
    return { hour: 7 + Math.floor(R() * 14), day: Math.floor(R() * 7), payday: R() < 0.4, amt: [100, 200, 200, 500, 1000][Math.floor(R() * 5)] };
  }

  run(c: Ctx, record: boolean, clock: string) {
    this.checkins();
    const scored = this.agents.map((a) => { const [p, f] = score(a, c); return { a, p, f, tp: trueP(a, c), u: this.rng() }; });
    scored.sort((x, y) => y.p - x.p);
    const top = scored[0];
    const cands = scored.filter((s) => s.a.ck && s.a.ck.cash).sort((x, y) => x.a.ck!.age - y.a.ck!.age);
    const rule = cands[0] ?? null;
    const engOk = top.u < top.tp;
    const ruleOk = rule ? rule.u < rule.tp : false;
    if (record) {
      const s = this.stats;
      s.n += 1; s.eng += +engOk; s.rule += +ruleOk; s.save += +(engOk && !ruleOk);
      for (const a of this.agents) if (a.ck) a.ck.cash ? a.cok++ : a.cfail++;
      engOk ? top.a.ok++ : top.a.fail++;
      if (rule && rule.a !== top.a) ruleOk ? rule.a.ok++ : rule.a.fail++;
      this.series.push({ e: +engOk, r: +ruleOk });
      this.log.unshift({ ts: clock, amount: c.amt, engine: top.a.name, engine_p: r4(top.p), engine_ok: engOk, rule: rule?.a.name ?? null, rule_ok: ruleOk });
      this.log = this.log.slice(0, 40);
    }
    const { agents: _a, ...cityInfo } = CITY[this.city];
    return {
      ctx: c, city: { key: this.city, ...cityInfo },
      agents: this.agents.map(({ id, name, area, x, y }) => ({ id, name, area, x, y })),
      ranked: scored.map((s, i) => ({ id: s.a.id, name: s.a.name, area: s.a.area, km: this.dist(s.a), p: r4(s.p), rank: i + 1,
        drivers: s.f.map(([name, value, detail]) => ({ name, value: r4(value), detail })) })),
      top: top.a.id, rule: rule ? rule.a.id : null, rule_rank: rule ? scored.indexOf(rule) + 1 : null, rule_p: rule ? r4(rule.p) : null,
      engine_ok: engOk, rule_ok: ruleOk, recorded: record,
      stats: { ...this.stats }, series: this.series.slice(-200), log: [...this.log],
    };
  }
}

const sessions = new Map<string, Sandbox>();
export function sandboxRun(b: any) {
  const city = b.city || "gab";
  let sid: string = b.sid;
  let sb = sid ? sessions.get(sid) : undefined;
  if (!sb) { sid = Math.random().toString(16).slice(2, 18); sb = new Sandbox(city); sessions.set(sid, sb); }
  if (b.reset || sb.city !== city) sb.reset(city);
  const ctx: Ctx = b.live ? sb.live() : { amt: b.amt ?? 200, day: b.day ?? 4, hour: b.hour ?? 15, payday: b.payday ?? true };
  return { sid, ...sb.run(ctx, !!(b.record || b.live), b.clock || "") };
}
