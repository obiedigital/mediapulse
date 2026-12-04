import "./demo.css";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Providers } from "@/app/providers";
import { Shell } from "@/components/shell";
import Overview from "@/app/(portal)/page";
import Forecast from "@/app/(portal)/forecast/page";
import Alerts from "@/app/(portal)/alerts/page";
import Agents from "@/app/(portal)/agents/page";
import AgentProfile from "@/app/(portal)/agents/[id]/page";
import Model from "@/app/(portal)/model/page";
import Impact from "@/app/(portal)/impact/page";
import Sandbox from "@/app/(portal)/sandbox/page";
import Admin from "@/app/(portal)/admin/page";
import Login from "@/app/login/page";
import MaxitEmbed from "@/app/embed/maxit/page";
import { loadCore } from "./api";
import { usePath } from "./router";

// No server to stream from in the preview: alert changes refresh the page directly.
class QuietEventSource {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: Event) => void) | null = null;
  close() {}
  addEventListener() {}
  removeEventListener() {}
}
(window as any).EventSource = QuietEventSource;

const PAGES: Record<string, () => React.ReactElement> = {
  "/": Overview, "/forecast": Forecast, "/alerts": Alerts, "/agents": Agents, "/model": Model,
  "/impact": Impact, "/sandbox": Sandbox, "/admin": Admin,
};

function Toast() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let t: any;
    const on = (e: Event) => { setMsg((e as CustomEvent).detail); clearTimeout(t); t = setTimeout(() => setMsg(null), 5000); };
    window.addEventListener("rekwano-toast", on);
    return () => window.removeEventListener("rekwano-toast", on);
  }, []);
  if (!msg) return null;
  return <div role="status" className="fixed bottom-4 left-1/2 z-[100] w-[min(92vw,460px)] -translate-x-1/2 rounded-xl border border-sky/50 bg-panel px-4 py-3 text-sm shadow-2xl">{msg}</div>;
}

function App() {
  const path = usePath();
  let page: React.ReactNode;
  if (path === "/login") page = <Login />;
  else if (path === "/embed/maxit") page = <MaxitEmbed />;
  else {
    const P = path.startsWith("/agents/") ? AgentProfile : PAGES[path] ?? Overview;
    page = <Shell><P key={path} /></Shell>;
  }
  return <Providers>{page}<Toast /></Providers>;
}

loadCore().then(
  () => createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>),
  () => { document.getElementById("boot")!.textContent = "The demo data could not be loaded. Reload the page to try again."; },
);
