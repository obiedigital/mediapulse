"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Activity, BarChart3, Bell, Bookmark, FlaskConical, Gauge, HeartHandshake, LogOut, Map, Menu, Settings, Smartphone, Users, X,
} from "lucide-react";
import { api, getToken, setToken } from "@/lib/api";
import { cn } from "@/lib/cn";
import { fmtTs } from "@/lib/format";
import { useSession, type Filters } from "@/lib/session";
import { DrillProvider } from "./drill";
import { Button, Seg } from "./ui";

const NAV = [
  { href: "/", label: "Network overview", icon: Gauge },
  { href: "/forecast", label: "Cash forecast", icon: Activity },
  { href: "/alerts", label: "Alerts and actions", icon: Bell },
  { href: "/agents", label: "Agents", icon: Users },
  { href: "/model", label: "Model performance", icon: BarChart3 },
  { href: "/impact", label: "Customer impact", icon: HeartHandshake },
  { href: "/sandbox", label: "Simulation sandbox", icon: FlaskConical },
  { href: "/admin", label: "Admin", icon: Settings, perm: "admin" },
];

function SavedViews() {
  const { filters, setFilters } = useSession();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [views, setViews] = useState<{ id: number; name: string; path: string; filters: Filters }[]>([]);
  const load = () => api("/views").then(setViews).catch(() => {});
  useEffect(() => { if (open) load(); }, [open]);
  const [name, setName] = useState("");
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = name.trim() || `${filters.city === "all" ? "All cities" : filters.city} · P${filters.amount} · ${filters.range}`;
    await api("/views", { method: "POST", body: JSON.stringify({ name: n, path, filters }) });
    setName("");
    load();
  };
  return (
    <div className="relative">
      <Button variant="outline" size="sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}><Bookmark size={14} />Views</Button>
      {open && (
        <div className="absolute right-0 z-40 mt-1 w-72 rounded-lg border border-line bg-navy-2 p-2 shadow-xl">
          <form onSubmit={save} className="flex gap-1.5">
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Name this view" aria-label="View name"
              className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-navy px-2 text-sm placeholder:text-mute focus:border-sky focus:outline-none" />
            <Button size="sm" type="submit">Save</Button>
          </form>
          <div className="mt-2 max-h-64 overflow-auto">
            {!views.length && <p className="p-2 text-xs text-mute">No saved views yet.</p>}
            {views.map((v) => (
              <div key={v.id} className="flex items-center gap-1 rounded hover:bg-panel">
                <button className="min-w-0 flex-1 truncate px-2 py-1.5 text-left text-sm" onClick={() => { setFilters(v.filters); router.push(v.path); setOpen(false); }}>
                  {v.name}<span className="block text-[11px] text-mute">{v.path}</span>
                </button>
                <button aria-label={`Delete ${v.name}`} className="p-1.5 text-mute hover:text-bad" onClick={async () => { await api(`/views/${v.id}`, { method: "DELETE" }); load(); }}><X size={14} /></button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function GlobalFilters() {
  const { filters, setFilters, me } = useSession();
  const cities = me?.cities ?? [];
  return (
    <div className="flex flex-nowrap items-center gap-2 lg:flex-wrap">
      {me?.user.scope_city ? (
        <span className="rounded-lg bg-navy px-2.5 py-1.5 text-xs font-bold text-soft">{me.user.scope_city} only</span>
      ) : (
        <Seg label="City" value={filters.city} onChange={(city) => setFilters({ city })}
          options={[{ value: "all", label: "All" }, ...cities.map((c) => ({ value: c, label: c }))]} />
      )}
      <Seg label="Time range" value={filters.range} onChange={(range) => setFilters({ range })}
        options={(["24h", "7d", "30d", "90d"] as const).map((r) => ({ value: r, label: r }))} />
      <Seg label="Amount" value={filters.amount} onChange={(amount) => setFilters({ amount })}
        options={[100, 200, 500, 1000].map((a) => ({ value: a, label: `P${a}` }))} />
    </div>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { me, can } = useSession();
  const path = usePathname();
  const router = useRouter();
  const [navOpen, setNavOpen] = useState(false);
  useEffect(() => { if (!getToken()) router.replace("/login"); }, [router]);
  useEffect(() => setNavOpen(false), [path]);

  const nav = NAV.filter((n) => !n.perm || can(n.perm));
  const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  return (
    <DrillProvider>
      {me?.tenant.is_demo && (
        <div className="sticky top-0 z-40 h-[23px] truncate bg-[#FBE1D2] px-3 py-1 text-center text-[11px] leading-[15px] font-bold tracking-wider whitespace-nowrap text-[#8A3208]">
          DEMO DATA · SYNTHETIC<span className="hidden sm:inline"> NETWORK FOR GABORONE AND FRANCISTOWN · SIMULATED FIGURES ARE NOT REKWANO RESULTS</span>
        </div>
      )}
      <div className="flex min-h-screen">
        <aside className={cn(
          "fixed inset-y-0 left-0 z-50 w-60 shrink-0 border-r border-line/60 bg-navy-2 transition-transform md:sticky md:top-0 md:h-screen md:translate-x-0",
          navOpen ? "translate-x-0" : "-translate-x-full",
        )}>
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between px-4 pt-5 pb-4">
              <Link href="/" className="block">
                <div className="text-lg font-bold">re<span className="text-orange">K</span>wano</div>
                <div className="text-[10px] font-bold tracking-[.18em] text-mute uppercase">Intelligence portal</div>
              </Link>
              <button className="text-soft md:hidden" onClick={() => setNavOpen(false)} aria-label="Close menu"><X size={20} /></button>
            </div>
            <nav className="flex-1 space-y-0.5 px-2" aria-label="Main">
              {nav.map(({ href, label, icon: Icon }) => (
                <Link key={href} href={href} aria-current={isActive(href) ? "page" : undefined}
                  className={cn("flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-bold transition-colors",
                    isActive(href) ? "bg-panel text-white" : "text-soft hover:bg-panel/60 hover:text-white")}>
                  <Icon size={16} className={isActive(href) ? "text-orange" : ""} />{label}
                </Link>
              ))}
              {me?.flags.maxit_embed && (
                <Link href="/embed/maxit" className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-bold text-soft hover:bg-panel/60 hover:text-white">
                  <Smartphone size={16} />Max it embed view
                </Link>
              )}
            </nav>
            <div className="border-t border-line/60 p-3 text-xs">
              {me && (
                <>
                  <div className="font-bold text-white">{me.user.name}</div>
                  <div className="text-mute">{me.tenant.name}</div>
                  <div className="mt-1 text-mute">Model {me.model_version} · data as of {fmtTs(me.as_of)} CAT</div>
                </>
              )}
              <button className="mt-2 inline-flex items-center gap-1.5 text-soft hover:text-white" onClick={() => { setToken(null); router.push("/login"); }}>
                <LogOut size={13} />Switch role or sign out
              </button>
            </div>
          </div>
        </aside>
        {navOpen && <div className="fixed inset-0 z-40 bg-black/50 md:hidden" onClick={() => setNavOpen(false)} />}
        <div className="min-w-0 flex-1">
          <header className={cn("sticky z-30", me?.tenant.is_demo ? "top-[23px]" : "top-0", " flex items-center gap-2 border-b border-line/60 bg-navy/95 px-3 py-2 backdrop-blur sm:px-5")}>
            <button className="text-soft md:hidden" onClick={() => setNavOpen(true)} aria-label="Open menu"><Menu size={22} /></button>
            <div className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]"><GlobalFilters /></div>
            <SavedViews />
          </header>
          <main className="px-3 py-4 sm:px-5 sm:py-5">{children}</main>
          <footer className="px-5 pb-6 text-[11px] text-mute">
            reKwano shows status tiers and probabilities only; it moves no money and shows no balances. Observed, Simulated
            and Projected figures are labelled separately. Built for Botswana&apos;s Data Protection Act 2024: hashed customer
            identifiers, access logging and retention settings.
          </footer>
        </div>
      </div>
    </DrillProvider>
  );
}
