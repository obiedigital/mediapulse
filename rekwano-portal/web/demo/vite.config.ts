// Static preview build: the portal's pages and components, served without the API.
// Data comes from a snapshot of the demo API (export_data.py); see README "Static preview".
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { defineConfig } from "vite";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: r("."),
  base: "./",
  plugins: [react(), tailwind()],
  resolve: {
    alias: [
      { find: "@/lib/api", replacement: r("./api.ts") },
      { find: /^@\//, replacement: r("../src/") },
      { find: "next/link", replacement: r("./shims/link.tsx") },
      { find: "next/navigation", replacement: r("./shims/navigation.ts") },
      { find: "next/dynamic", replacement: r("./shims/dynamic.tsx") },
    ],
  },
  define: {
    "process.env.NEXT_PUBLIC_MAP_TILES": JSON.stringify("off"),
    "process.env.NEXT_PUBLIC_MAP_STYLE_URL": "undefined",
  },
  build: { outDir: r("./dist"), emptyOutDir: true, chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 },
});
