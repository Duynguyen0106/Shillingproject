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

export default function JoinNameCard({
  ticker,
  onReady
}: {
  ticker: string;
  onReady: (displayName: string) => void;
}) {
  const [name, setName] = useState("");
  const [status, setStatus] = useState("");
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

  function save() {
    const next = name.trim();
    if (next.length < 2) {
      setStatus("Use at least 2 characters.");
      return;
    }
    storeSession(getStoredWallet(), next);
    onReady(next);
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
      <button type="button" className="btn" onClick={save}>
        Continue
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
