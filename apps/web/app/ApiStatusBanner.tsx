"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useApiHealth } from "../lib/useApiHealth";
import { API_BASE } from "../lib/config";

const DISMISS_KEY = "shillops.api-banner.dismissed";

export default function ApiStatusBanner() {
  const pathname = usePathname();
  const { status, retry } = useApiHealth();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setDismissed(sessionStorage.getItem(DISMISS_KEY) === "1");
    }
  }, []);

  // Clear dismiss when API comes back so next outage still shows
  useEffect(() => {
    if (status === "online") {
      sessionStorage.removeItem(DISMISS_KEY);
      setDismissed(false);
    }
  }, [status]);

  if (pathname === "/" || pathname?.startsWith("/embed/")) return null;
  if (dismissed) return null;
  if (status === "online" || status === "checking") return null;

  const dismiss = () => {
    sessionStorage.setItem(DISMISS_KEY, "1");
    setDismissed(true);
  };

  const waking = status === "waking";

  return (
    <div className={`api-status-banner ${waking ? "api-status-waking" : ""}`} role="alert">
      <div className="api-status-banner-inner">
        <span className="api-status-icon" aria-hidden>{waking ? "…" : "!"}</span>
        <div className="api-status-copy">
          <strong>{waking ? "Waking API…" : "API offline"}</strong>
          <span className="muted">
            {waking
              ? `Free-tier API sleeps after ~15 min idle. Cold start can take up to a minute — hang tight (${API_BASE}).`
              : `Cannot reach ${API_BASE}. If you are on localhost, the API only allows the production web origin unless CORS_ORIGINS includes yours. Otherwise the free-tier service may still be down — Retry in a moment.`}
          </span>
        </div>
        <div className="api-status-actions">
          <button type="button" className="btn btn-compact" onClick={() => void retry()}>
            Retry
          </button>
          <button type="button" className="api-status-dismiss" onClick={dismiss}>
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
}
