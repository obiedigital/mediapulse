"use client";
/* Customer-facing embed view for a super-app such as Max it. Behind the FLAG_MAXIT_EMBED flag.
   Shows status tiers only: no probabilities, balances or agent stock. */
import Link from "next/link";
import { useEffect, useState } from "react";
import { DemoTag, ErrorBox, Seg, Spinner } from "@/components/ui";
import { api, getToken } from "@/lib/api";
import { TIER } from "@/lib/format";

const SPOTS: Record<string, [number, number]> = { "Main Mall, Gaborone": [-24.6545, 25.9086], "Block 8, Gaborone": [-24.6285, 25.9555], "Blue Town, Francistown": [-21.165, 27.51] };
const COPY: Record<string, string> = { strong: "Very likely has cash", likely: "Likely has cash", unsure: "Might have cash", unlikely: "Probably no cash" };

export default function MaxitEmbed() {
  const [spot, setSpot] = useState(Object.keys(SPOTS)[0]);
  const [amount, setAmount] = useState(200);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!getToken()) { window.location.href = "/login"; return; }
    const [lat, lng] = SPOTS[spot];
    api(`/embed/nearby?lat=${lat}&lng=${lng}&amount=${amount}`).then(setData).catch((e) => setError(e.message));
  }, [spot, amount]);
  return (
    <main className="mx-auto max-w-[390px] p-3">
      <div className="mb-3 flex items-center justify-between"><Link href="/" className="text-xs text-sky">← Portal</Link><DemoTag /></div>
      <div className="rounded-2xl border border-line bg-panel p-4">
        <div className="eyebrow">Cash near you</div>
        <h1 className="mt-1 text-lg font-bold">Where can I cash out P{amount}?</h1>
        <select value={spot} onChange={(e) => setSpot(e.target.value)} aria-label="Your location" className="mt-2 h-9 w-full rounded-lg border border-line bg-navy px-2 text-sm">
          {Object.keys(SPOTS).map((s) => <option key={s}>{s}</option>)}
        </select>
        <div className="mt-2"><Seg label="Amount" value={amount} onChange={setAmount} options={[100, 200, 500, 1000].map((a) => ({ value: a, label: `P${a}` }))} /></div>
        <div className="mt-3 space-y-2">
          {error && <ErrorBox error={error} />}
          {!data && !error && <Spinner />}
          {data?.agents.map((a: any) => (
            <div key={a.id} className="flex items-center gap-3 rounded-xl bg-panel-2 p-3">
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: TIER[a.tier as keyof typeof TIER].color }} />
              <div className="min-w-0 flex-1"><div className="truncate font-bold">{a.name}</div><div className="text-xs text-soft">{a.km} km · {COPY[a.tier]}</div></div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-mute">Guidance only. Agent cash changes quickly; status is an estimate, not a guarantee.</p>
      </div>
      <p className="mt-3 text-[11px] text-mute">Embed preview, enabled by the Max it feature flag. A production embed would be served under the host app&apos;s session.</p>
    </main>
  );
}
