"use client";

import { useCallback, useEffect, useState } from "react";
import { API_BASE } from "./config";

export type ApiStatus = "checking" | "waking" | "online" | "offline";

/** Free-tier Render cold starts often need 30–60s; give health checks room. */
const HEALTH_TIMEOUT_MS = 45_000;
const WAKE_RETRY_MS = 8_000;

export function useApiHealth(pollMs = 30_000) {
  const [status, setStatus] = useState<ApiStatus>("checking");
  const [lastChecked, setLastChecked] = useState<Date | null>(null);

  const check = useCallback(async (opts?: { waking?: boolean }) => {
    if (opts?.waking) setStatus("waking");
    try {
      const res = await fetch(`${API_BASE}/health`, {
        cache: "no-store",
        signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS)
      });
      setStatus(res.ok ? "online" : "offline");
    } catch {
      setStatus("offline");
    }
    setLastChecked(new Date());
  }, []);

  useEffect(() => {
    void check({ waking: true });
    // Aggressive wake retries for the first ~90s after load
    const wakeAttempts = [WAKE_RETRY_MS, WAKE_RETRY_MS * 2, WAKE_RETRY_MS * 3, WAKE_RETRY_MS * 5];
    const timers = wakeAttempts.map((ms) =>
      setTimeout(() => {
        void check({ waking: true });
      }, ms)
    );
    const id = setInterval(() => void check(), pollMs);
    return () => {
      timers.forEach(clearTimeout);
      clearInterval(id);
    };
  }, [check, pollMs]);

  return { status, lastChecked, retry: () => check({ waking: true }) };
}
