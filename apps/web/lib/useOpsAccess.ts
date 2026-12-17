"use client";

import { useEffect, useState } from "react";
import { API_BASE } from "./config";
import { getStoredCommunityId } from "./community";
import { authHeaders, getStoredWallet } from "./session";
import { useConnectedWallet } from "./useConnectedWallet";

/** True when the signed-in wallet is a platform admin or community lead. */
export function useOpsAccess(): { showOps: boolean; loading: boolean } {
  const { connected, wallet } = useConnectedWallet();
  const [showOps, setShowOps] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!connected || !wallet) {
      setShowOps(false);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const communityId = getStoredCommunityId();
    Promise.all([
      fetch(`${API_BASE}/auth/session`, { headers: authHeaders() })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      communityId
        ? fetch(`${API_BASE}/communities/${communityId}`, { headers: authHeaders() })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : Promise.resolve(null)
    ]).then(([session, community]) => {
      if (cancelled) return;
      const isAdmin = Boolean(session?.isAdmin);
      const isLead = Boolean(community?.you?.isLead);
      setShowOps(isAdmin || isLead);
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [connected, wallet]);

  return { showOps, loading };
}

export function hasStoredOpsHint(): boolean {
  return Boolean(getStoredWallet());
}
