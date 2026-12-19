"use client";

import { useEffect, useState } from "react";
import LinkXHandle from "./LinkXHandle";
import { API_BASE } from "../lib/config";
import { authHeaders, getStoredDisplayName, getStoredWallet, storeSession } from "../lib/session";

export function needsRoomName(): boolean {
  if (typeof window === "undefined") return false;
  const name = (localStorage.getItem("shillops.displayName") || "").trim();
  return !name || name.toLowerCase() === "raider";
}

export async function saveDisplayName(displayName: string): Promise<{ ok: true; displayName: string } | { ok: false; error: string }> {
  const next = displayName.trim();
  if (next.length < 2) return { ok: false, error: "Use at least 2 characters." };
  if (next.toLowerCase() === "raider") return { ok: false, error: "Choose a name other than Raider." };
  try {
    const res = await fetch(`${API_BASE}/me`, {
      method: "PATCH",
      headers: authHeaders(),
      body: JSON.stringify({ displayName: next })
    });
    const body = (await res.json().catch(() => null)) as { displayName?: string | null; error?: string } | null;
    if (!res.ok) return { ok: false, error: body?.error || "Could not save that name." };
    const saved = (body?.displayName || next).trim();
    storeSession(getStoredWallet(), saved);
    return { ok: true, displayName: saved };
  } catch {
    return { ok: false, error: "Could not save that name. Check your connection." };
  }
}

export default function JoinNameCard({
  ticker,
  onReady
}: {
  ticker: string;
  onReady: (displayName: string) => void;
}) {
  const [name, setName] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [xHandle, setXHandle] = useState<string | null>(null);
  const [xVerified, setXVerified] = useState(false);
  const [xVerifyToken, setXVerifyToken] = useState<string | null>(null);

  useEffect(() => {
    const current = getStoredDisplayName("");
    if (current && current.toLowerCase() !== "raider") setName(current);
    void fetch(`${API_BASE}/me`, { headers: authHeaders() })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { xHandle?: string | null; xVerified?: boolean; xVerifyToken?: string | null } | null) => {
        if (!body) return;
        setXHandle(body.xHandle ?? null);
        setXVerified(Boolean(body.xVerified));
        setXVerifyToken(body.xVerifyToken ?? null);
      })
      .catch(() => undefined);
  }, []);

  async function save() {
    setBusy(true);
    setStatus("");
    const result = await saveDisplayName(name);
    setBusy(false);
    if (!result.ok) {
      setStatus(result.error);
      return;
    }
    onReady(result.displayName);
  }

  return (
    <div className="card join-name-card">
      <h3>Name for ${ticker}</h3>
      <p className="muted">This is how the room will see you. You can link X now or later on Me.</p>
      <label>
        Display name
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Your name in the room"
          maxLength={32}
        />
      </label>
      <button type="button" className="btn" disabled={busy} onClick={() => void save()}>
        {busy ? "Saving…" : "Continue"}
      </button>
      {status ? <p className="muted">{status}</p> : null}
      <LinkXHandle
        xHandle={xHandle}
        xVerified={xVerified}
        xVerifyToken={xVerifyToken}
        onUpdated={() => {
          void fetch(`${API_BASE}/me`, { headers: authHeaders() })
            .then((res) => (res.ok ? res.json() : null))
            .then((body: { xHandle?: string | null; xVerified?: boolean; xVerifyToken?: string | null } | null) => {
              if (!body) return;
              setXHandle(body.xHandle ?? null);
              setXVerified(Boolean(body.xVerified));
              setXVerifyToken(body.xVerifyToken ?? null);
            })
            .catch(() => undefined);
        }}
      />
    </div>
  );
}
