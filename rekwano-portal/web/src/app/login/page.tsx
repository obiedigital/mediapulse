"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DemoTag, ErrorBox, Spinner } from "@/components/ui";
import { api, setToken } from "@/lib/api";
import { useSession } from "@/lib/session";

type Persona = { id: string; name: string; role: string; role_label: string; scope_city: string | null };
const JOBS: Record<string, string> = {
  ops_lead: "See network health and act on predicted cash gaps today.",
  data_team: "Trace model accuracy, drivers and customer impact. Upload backtests, retrain.",
  area_manager: "Drill into a city, area or single agent.",
  admin: "Data quality, retraining, tenants, roles, keys and retention.",
};

export default function Login() {
  const [personas, setPersonas] = useState<Persona[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const { refreshMe } = useSession();
  useEffect(() => {
    api<Persona[]>("/auth/personas").then(setPersonas).catch((e) => setError(e.message));
  }, []);
  const pick = async (id: string) => {
    try {
      const { token } = await api<{ token: string }>("/auth/demo-login", { method: "POST", body: JSON.stringify({ user_id: id }) });
      setToken(token);
      await refreshMe();
      router.push("/");
    } catch (e: any) {
      setError(e.message);
    }
  };
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-5 py-10">
      <div className="eyebrow">reKwano · Intelligence portal</div>
      <h1 className="mt-2 text-3xl font-bold">Which agents will run out of cash, when, and what to do about it.</h1>
      <p className="mt-3 text-soft">
        Sign in through your organisation&apos;s SSO in production. This environment runs on a synthetic demo network for
        Gaborone and Francistown, so choose a demo role. <DemoTag className="ml-1 align-middle" />
      </p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {error && <div className="sm:col-span-2"><ErrorBox error={`${error}. Is the API running and seeded?`} /></div>}
        {!personas && !error && <Spinner />}
        {personas?.map((p) => (
          <button key={p.id} onClick={() => pick(p.id)} className="rounded-xl border border-line bg-panel p-4 text-left transition-colors hover:border-orange focus-visible:outline-2 focus-visible:outline-sky">
            <div className="font-bold">{p.role_label}{p.scope_city ? `, ${p.scope_city}` : ""}</div>
            <div className="mt-1 text-sm text-soft">{JOBS[p.role]}</div>
          </button>
        ))}
      </div>
      <p className="mt-8 text-xs text-mute">
        reKwano shows status tiers and probabilities only. It moves no money and stores no balances, PINs or wallet contents.
        Customer identifiers are hashed on arrival.
      </p>
    </main>
  );
}
