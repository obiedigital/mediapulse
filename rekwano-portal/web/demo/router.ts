/* In-memory router for the static preview. Each view also gets a plain #name so the
   artifact viewer can bookmark it: #forecast, #agent-AG-GAB-001, #embed-maxit. */
import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
let path = fromHash(typeof location !== "undefined" ? location.hash : "");

export function toHash(p: string): string {
  const clean = p.split("?")[0].replace(/\/+$/, "") || "/";
  if (clean === "/") return "overview";
  const m = clean.match(/^\/agents\/([A-Za-z0-9-]+)$/);
  if (m) return `agent-${m[1]}`;
  return clean.slice(1).replace(/\//g, "-");
}

export function fromHash(h: string): string {
  const n = h.replace(/^#/, "");
  if (!n || n === "overview") return "/";
  if (n.startsWith("agent-")) return `/agents/${n.slice(6)}`;
  if (n === "embed-maxit") return "/embed/maxit";
  return `/${n}`;
}

function emit() {
  listeners.forEach((l) => l());
}

export function navigate(to: string) {
  const next = to.split("?")[0] || "/";
  if (next === path) return;
  path = next;
  try {
    history.pushState(null, "", `#${toHash(next)}`);
  } catch {}
  window.scrollTo(0, 0);
  emit();
}

if (typeof window !== "undefined") {
  window.addEventListener("hashchange", () => {
    const n = location.hash.replace(/^#/, "");
    if (n === "export") {
      window.dispatchEvent(new CustomEvent("rekwano-toast", { detail: "CSV exports download from the full portal. This preview runs on a snapshot of the demo data." }));
      try { history.replaceState(null, "", `#${toHash(path)}`); } catch {}
      return;
    }
    path = fromHash(location.hash);
    emit();
  });
  window.addEventListener("popstate", () => {
    path = fromHash(location.hash);
    emit();
  });
}

export function usePath() {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => path, () => path);
}
