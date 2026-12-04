"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, getToken } from "@/lib/api";

export type Me = {
  user: { id: string; name: string; role: string; role_label: string; scope_city: string | null };
  permissions: string[];
  tenant: { id: string; name: string; is_demo: boolean; country: string; retention_days: number; dsa_signed: boolean };
  as_of: string;
  data_start: string | null;
  model_version: string;
  cities: string[];
  flags: { maxit_embed: boolean };
};

export type Filters = { city: string; range: "24h" | "7d" | "30d" | "90d"; amount: number; horizon: "1h" | "4h" | "eod" };
const DEFAULT_FILTERS: Filters = { city: "all", range: "7d", amount: 200, horizon: "4h" };

type Ctx = {
  me: Me | null;
  filters: Filters;
  setFilters: (f: Partial<Filters>) => void;
  can: (perm: string) => boolean;
  refreshMe: () => Promise<void>;
  qs: (extra?: Record<string, string | number | undefined>) => string;
};
const SessionCtx = createContext<Ctx | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [filters, setF] = useState<Filters>(DEFAULT_FILTERS);

  const refreshMe = useCallback(async () => {
    if (!getToken()) return;
    const m = await api<Me>("/me");
    setMe(m);
    if (m.user.scope_city) setF((f) => ({ ...f, city: m.user.scope_city! }));
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("rekwano.filters");
      if (saved) setF({ ...DEFAULT_FILTERS, ...JSON.parse(saved) });
    } catch {}
    refreshMe().catch(() => {});
  }, [refreshMe]);

  const setFilters = useCallback((p: Partial<Filters>) => {
    setF((f) => {
      const n = { ...f, ...p };
      localStorage.setItem("rekwano.filters", JSON.stringify(n));
      return n;
    });
  }, []);

  const value = useMemo<Ctx>(() => {
    const city = me?.user.scope_city ?? filters.city;
    return {
      me,
      filters: { ...filters, city },
      setFilters,
      refreshMe,
      can: (p) => !!me?.permissions.includes(p),
      qs: (extra = {}) => {
        const q = new URLSearchParams();
        if (city && city !== "all") q.set("city", city);
        q.set("range", filters.range);
        q.set("amount", String(filters.amount));
        q.set("horizon", filters.horizon);
        for (const [k, v] of Object.entries(extra)) if (v !== undefined) q.set(k, String(v));
        return q.toString();
      },
    };
  }, [me, filters, setFilters, refreshMe]);

  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

export function useSession() {
  const c = useContext(SessionCtx);
  if (!c) throw new Error("SessionProvider missing");
  return c;
}
