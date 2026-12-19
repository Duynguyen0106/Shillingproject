"use client";

import { useEffect } from "react";
import { API_BASE } from "../lib/config";
import {
  authHeaders,
  clearSession,
  ensureApiCredentials,
  displayNameForSession,
  getStoredWallet,
  hydrateSessionToken,
  markSessionReady,
  storeSession
} from "../lib/session";

/** Patches fetch for API cookies and revalidates the session on load. */
export default function SessionBootstrap() {
  useEffect(() => {
    ensureApiCredentials();
    hydrateSessionToken();
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`${API_BASE}/auth/session`, {
          credentials: "include",
          headers: authHeaders()
        });
        if (cancelled) return;
        if (!res.ok) {
          // Stale wallet chrome without a live session — clear so Shill can't lie.
          if (getStoredWallet()) clearSession();
          return;
        }
        const data = (await res.json()) as {
          wallet?: string;
          user?: { displayName?: string | null };
        };
        if (data.wallet) {
          storeSession(data.wallet, displayNameForSession(data.user?.displayName));
        }
      } catch {
        // Network blip: if we only have wallet chrome and no Bearer, drop it so
        // the UI doesn't claim "signed in" while Shill 401s.
        hydrateSessionToken();
        if (getStoredWallet() && !authHeaders().authorization) {
          clearSession();
        }
      } finally {
        if (!cancelled) markSessionReady();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return null;
}
