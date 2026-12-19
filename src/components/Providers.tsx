"use client";

import { useEffect, type ReactNode } from "react";
import { AuthProvider } from "@/lib/auth";

/** Load every game's code once the hub is idle so the service worker caches it for offline play. */
function warmGameChunks() {
  void import("@/games/chess/ChessGame");
  void import("@/games/ludo/LudoGame");
  void import("@/games/carrom/CarromGame");
  void import("@/games/property/PropertyGame");
  void import("@/games/cipher/CipherGame");
}

export function Providers({ children }: { children: ReactNode }) {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    const idle = (cb: () => void) => ("requestIdleCallback" in window ? window.requestIdleCallback(cb, { timeout: 4000 }) : setTimeout(cb, 2500));
    idle(warmGameChunks);
  }, []);
  return <AuthProvider>{children}</AuthProvider>;
}
