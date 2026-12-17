"use client";

import { useEffect } from "react";
import { API_BASE } from "../lib/config";
import { clearSession, ensureApiCredentials, getStoredWallet, storeSession } from "../lib/session";

/** Patches fetch for API cookies and revalidates the session on load. */
export default function SessionBootstrap() {
  useEffect(() => {
    ensureApiCredentials();
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/session`, {
          credentials: "include",
          headers: { "content-type": "application/json" }
        });
        if (cancelled) return;
        if (!res.ok) {
          if (getStoredWallet()) clearSession();
          return;
        }
        const data = (await res.json()) as {
          wallet?: string;
          user?: { displayName?: string | null };
        };
        if (data.wallet) {
          storeSession(data.wallet, data.user?.displayName || "Raider");
        }
      } catch {
        /* offline — leave local chrome as-is */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return null;
}
