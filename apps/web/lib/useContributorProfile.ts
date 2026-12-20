"use client";

import { useEffect, useState } from "react";
import { API_BASE } from "./config";
import { getStoredCommunity, getStoredCommunityId, storeCommunity } from "./community";
import { authHeaders } from "./session";
import { useConnectedWallet } from "./useConnectedWallet";
import type { FocusRaid } from "./shillAction";

export type ContributorClaim = {
  missionId: string;
  title: string;
  status: string;
  priority: string;
  claimedAt: string;
};

export type ContributorSubmission = {
  id: string;
  taskId: string;
  taskTitle: string;
  missionId: string;
  missionTitle: string;
  proofUrl: string;
  pointsAwarded: number;
  isVerified: boolean;
  submittedAt: string;
};

export type ContributorLink = {
  code: string;
  targetUrl: string;
  missionId: string | null;
  missionTitle: string | null;
  clicks: number;
};

export type ContributorNextPlay = {
  missionId: string;
  missionTitle: string;
  taskId: string;
  taskTitle: string;
  playId?: string | null;
};

export type ContributorShill = {
  id: string;
  at: string;
  reshill: boolean;
  post?: {
    id: string;
    url: string;
    authorHandle: string;
    text?: string;
    kind?: string;
  } | null;
};

export type ContributorRoom = {
  id: string;
  name: string;
  ticker: string;
  chainId?: string | null;
  contractAddress?: string | null;
  dexUrl?: string | null;
  role?: string;
};

export type ContributorProfile = {
  id: string;
  wallet: string;
  displayName?: string | null;
  xHandle?: string | null;
  xVerified?: boolean;
  xVerifyToken?: string | null;
  communityId: string;
  points: number;
  pointsBurned?: number;
  pointsAvailable?: number;
  rank: number | null;
  clicks?: number;
  claimedMissionIds: string[];
  nextPlay?: ContributorNextPlay | null;
  claims: ContributorClaim[];
  submissions: ContributorSubmission[];
  links?: ContributorLink[];
  shills?: ContributorShill[];
  focus?: FocusRaid | null;
};

export function useContributorProfile() {
  const { connected, wallet, label } = useConnectedWallet();
  const [profile, setProfile] = useState<ContributorProfile | null>(null);
  const [rooms, setRooms] = useState<ContributorRoom[]>([]);
  const [communityId, setCommunityId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const roomsRes = await fetch(`${API_BASE}/me/communities`, { headers: authHeaders() });
      if (!roomsRes.ok) {
        setProfile(null);
        setRooms([]);
        setCommunityId("");
        setError("Could not load your rooms.");
        return;
      }
      const roomsBody = (await roomsRes.json()) as { communities?: ContributorRoom[] };
      const nextRooms = roomsBody.communities ?? [];
      setRooms(nextRooms);

      const stored = getStoredCommunityId("");
      const selected = nextRooms.find((room) => room.id === stored) ?? nextRooms[0] ?? null;
      if (!selected) {
        setCommunityId("");
        const sessionRes = await fetch(`${API_BASE}/auth/session`, { headers: authHeaders() });
        const session = sessionRes.ok ? await sessionRes.json() : null;
        setProfile(
          session?.user
            ? {
                id: session.user.id ?? "",
                wallet: session.wallet ?? wallet ?? "",
                displayName: session.user.displayName,
                xHandle: session.user.xHandle,
                xVerified: session.user.xVerified,
                communityId: "",
                points: 0,
                rank: null,
                claimedMissionIds: [],
                claims: [],
                submissions: []
              }
            : null
        );
        if (!session?.user) setError("Could not load your account.");
        return;
      }

      if (selected.id !== stored) {
        const meta = getStoredCommunity();
        storeCommunity({
          id: selected.id,
          name: selected.name,
          ticker: selected.ticker,
          chainId: selected.chainId ?? meta?.chainId,
          contractAddress: selected.contractAddress ?? meta?.contractAddress,
          dexUrl: selected.dexUrl ?? meta?.dexUrl
        });
      }
      setCommunityId(selected.id);

      const res = await fetch(`${API_BASE}/me?communityId=${encodeURIComponent(selected.id)}`, { headers: authHeaders() });
      if (!res.ok) {
        setProfile(null);
        setError("Could not load your ops.");
        return;
      }
      setProfile(await res.json());
    } catch {
      setProfile(null);
      setError("Could not load your ops.");
    } finally {
      setLoading(false);
    }
  };

  const selectRoom = (room: ContributorRoom) => {
    storeCommunity({
      id: room.id,
      name: room.name,
      ticker: room.ticker,
      chainId: room.chainId,
      contractAddress: room.contractAddress,
      dexUrl: room.dexUrl
    });
  };

  useEffect(() => {
    if (!connected) {
      setProfile(null);
      setRooms([]);
      setCommunityId("");
      setError("");
      return;
    }
    void load();
    window.addEventListener("shillops-ops", load);
    window.addEventListener("shillops-session", load);
    window.addEventListener("shillops-community", load);
    return () => {
      window.removeEventListener("shillops-ops", load);
      window.removeEventListener("shillops-session", load);
      window.removeEventListener("shillops-community", load);
    };
  }, [connected, wallet]);

  return { profile, rooms, communityId, loading, error, connected, wallet, label, reload: load, selectRoom };
}
