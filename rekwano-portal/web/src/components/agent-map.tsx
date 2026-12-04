"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import maplibregl, { type StyleSpecification } from "maplibre-gl";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { TIER, tierOf } from "@/lib/format";

export type MapAgent = { id: string; name: string; area: string; city: string; lat: number; lng: number; p: number };

// NEXT_PUBLIC_MAP_TILES=off draws agents on a plain background (used by the static preview,
// whose host blocks third-party tiles).
const NO_TILES = process.env.NEXT_PUBLIC_MAP_TILES === "off";
const BG_ONLY: StyleSpecification = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#12364D" } }] };
const STYLE: StyleSpecification | string = NO_TILES ? BG_ONLY : process.env.NEXT_PUBLIC_MAP_STYLE_URL || {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "© OpenStreetMap contributors",
      maxzoom: 18,
    },
  },
  layers: [
    { id: "bg", type: "background", paint: { "background-color": "#12364D" } },
    {
      id: "osm", type: "raster", source: "osm",
      paint: { "raster-saturation": -0.9, "raster-brightness-max": 0.45, "raster-contrast": 0.1, "raster-opacity": 0.75 },
    },
  ],
};

const CENTERS: Record<string, [number, number, number]> = {
  Gaborone: [25.918, -24.645, 11.4],
  Francistown: [27.5, -21.17, 12.1],
  all: [26.6, -22.9, 6.2],
};

function geojson(agents: MapAgent[]) {
  return {
    type: "FeatureCollection" as const,
    features: agents.map((a) => {
      const t = tierOf(a.p);
      return {
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [a.lng, a.lat] },
        properties: { id: a.id, name: a.name, area: a.area, p: a.p, color: TIER[t].color, risk: t === "unlikely" ? 1 : 0, tier: TIER[t].label },
      };
    }),
  };
}

export default function AgentMap({ agents, city, amount, horizon, height = 420 }: {
  agents: MapAgent[]; city: string; amount: number; horizon: string; height?: number;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const router = useRouter();
  const ctx = useRef({ amount, horizon });
  ctx.current = { amount, horizon };

  useEffect(() => {
    if (!el.current) return;
    const c = CENTERS[city] ?? CENTERS.all;
    const m = new maplibregl.Map({ container: el.current, style: STYLE as any, center: [c[0], c[1]], zoom: c[2], attributionControl: { compact: true } });
    map.current = m;
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    if (NO_TILES) {
      // No basemap: label the two cities so the dots have context.
      for (const [name, lng, lat] of [["Gaborone", 25.9089, -24.6282], ["Francistown", 27.5079, -21.1661]] as const) {
        const lab = document.createElement("div");
        lab.textContent = name;
        lab.style.cssText = "font:700 11px Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#7FA3BA;pointer-events:none";
        new maplibregl.Marker({ element: lab, anchor: "left", offset: [22, 0] }).setLngLat([lng, lat]).addTo(m);
        const show = () => { lab.style.display = m.getZoom() < 9 ? "" : "none"; };
        m.on("zoom", show);
        show();
      }
    }
    m.on("load", () => {
      m.addSource("agents", { type: "geojson", data: geojson(agents) });
      m.addLayer({
        id: "agents", type: "circle", source: "agents",
        paint: {
          "circle-color": ["get", "color"],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, ["case", ["==", ["get", "risk"], 1], 4, 3], 12, ["case", ["==", ["get", "risk"], 1], 8, 6]],
          "circle-stroke-color": ["case", ["==", ["get", "risk"], 1], "#FFFFFF", "#0E2F44"],
          "circle-stroke-width": ["case", ["==", ["get", "risk"], 1], 2, 1.5],
        },
      });
      m.on("mouseenter", "agents", () => (m.getCanvas().style.cursor = "pointer"));
      m.on("mouseleave", "agents", () => (m.getCanvas().style.cursor = ""));
      m.on("click", "agents", (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const pr = f.properties as any;
        const div = document.createElement("div");
        div.innerHTML = `<div style="font-weight:700;font-size:13px">${pr.name}</div>
          <div style="color:#BFD3E0;font-size:12px">${pr.area} · ${pr.id}</div>
          <div style="margin-top:6px;font-size:13px"><b>${Math.round(pr.p * 100)}%</b> chance of P${ctx.current.amount} at ${ctx.current.horizon} · ${pr.tier}</div>
          <a href="/agents/${pr.id}" style="display:inline-block;margin-top:6px;color:#8FD0E6;font-size:12px">Open agent profile →</a>`;
        div.querySelector("a")!.addEventListener("click", (ev) => { ev.preventDefault(); router.push(`/agents/${pr.id}`); });
        new maplibregl.Popup({ closeButton: true, maxWidth: "260px" }).setLngLat((f.geometry as any).coordinates).setDOMContent(div).addTo(m);
      });
    });
    return () => { m.remove(); map.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const src = m.getSource("agents") as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(geojson(agents));
    else m.once("load", () => (m.getSource("agents") as maplibregl.GeoJSONSource)?.setData(geojson(agents)));
  }, [agents]);

  useEffect(() => {
    const c = CENTERS[city] ?? CENTERS.all;
    map.current?.flyTo({ center: [c[0], c[1]], zoom: c[2], duration: 600 });
  }, [city]);

  return (
    <div>
      <div ref={el} className="w-full overflow-hidden rounded-lg bg-panel-2" style={{ height }} role="img" aria-label={`Map of ${agents.length} agents coloured by predicted cash status`} />
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-soft">
        {(Object.keys(TIER) as (keyof typeof TIER)[]).map((t) => (
          <span key={t} className="inline-flex items-center gap-1.5">
            <span className="inline-block rounded-full" style={{ width: t === "unlikely" ? 11 : 9, height: t === "unlikely" ? 11 : 9, background: TIER[t].color, boxShadow: t === "unlikely" ? "0 0 0 2px #fff" : undefined }} />
            {TIER[t].label} <span className="text-mute">({TIER[t].desc})</span>
          </span>
        ))}
      </div>
    </div>
  );
}
