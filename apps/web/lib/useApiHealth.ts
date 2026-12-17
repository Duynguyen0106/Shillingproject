"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { API_BASE } from "./config";

export type ApiStatus = "checking" | "waking" | "online" | "offline";

/** Free-tier Render cold starts often need 30–60s; keep “waking” until this window ends. */
const HEALTH_TIMEOUT_MS = 20_000;
const WAKE_WINDOW_MS = 90_000;
const WAKE_RETRY_MS = 6_000;

export function useApiHealth(pollMs = 30_000) {
  const [status, setStatus] = useState<ApiStatus>("checking");
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const wakeStartedAt = useRef<number | null>(null);
  const failStreak = useRef(0);

  const check = useCallback(async (opts?: { waking?: boolean }) => {
    if (opts?.waking) {
      if (wakeStartedAt.current == null) wakeStartedAt.current = Date.now();
      setStatus((prev) => (prev === "online" ? prev : "waking"));
    }
    try {
      const res = await fetch(`${API_BASE}/health`, {
        cache: "no-store",
        signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS)
      });
      if (res.ok) {
        failStreak.current = 0;
        wakeStartedAt.current = null;
        setStatus("online");
      } else {
        failStreak.current += 1;
        const waking =
          wakeStartedAt.current != null && Date.now() - wakeStartedAt.current < WAKE_WINDOW_MS;
        setStatus(waking || failStreak.current < 3 ? "waking" : "offline");
      }
    } catch {
      failStreak.current += 1;
      const waking =
        wakeStartedAt.current != null && Date.now() - wakeStartedAt.current < WAKE_WINDOW_MS;
      // Stay on waking through the cold-start window; only then show offline
      setStatus(waking || failStreak.current < 3 ? "waking" : "offline");
    }
    setLastChecked(new Date());
  }, []);

  useEffect(() => {
    wakeStartedAt.current = Date.now();
    void check({ waking: true });
    const wakeAttempts = [WAKE_RETRY_MS, WAKE_RETRY_MS * 2, WAKE_RETRY_MS * 4, WAKE_RETRY_MS * 8, WAKE_RETRY_MS * 12];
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
