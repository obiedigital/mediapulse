import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "reKwano Intelligence Portal",
  description: "Cash availability forecasts and actions for mobile money agent networks.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0E2F44" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
