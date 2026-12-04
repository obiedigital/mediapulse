"use client";
import * as Tooltip from "@radix-ui/react-tooltip";
import { SessionProvider } from "@/lib/session";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <Tooltip.Provider>
      <SessionProvider>{children}</SessionProvider>
    </Tooltip.Provider>
  );
}
