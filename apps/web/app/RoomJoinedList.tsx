"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { API_BASE } from "../lib/config";
import { storeCommunity } from "../lib/community";
import { authHeaders } from "../lib/session";
import { runShill, type FocusRaid } from "../lib/shillAction";
import ConnectWalletButton from "./ConnectWalletButton";

export type JoinedCommunity = {
  id: string;
  name: string;
  ticker: string;
  description?: string | null;
  imageUrl?: string | null;
  chainId?: string | null;
  contractAddress?: string | null;
  dexUrl?: string | null;
  role: string;
  memberCount: number;
  shillCount: number;
  shills24h: number;
  postsShilled: number;
  youShillCount: number;
  unreadCount?: number;
  focusRaidLive: boolean;
  lastActivityAt?: string | null;
  lastActivityKind?: "chat" | "raid" | null;
  focus: FocusRaid | null;
}

function activityLabel(row: JoinedCommunity): string {
  if (!row.lastActivityAt) return "No room activity yet";
  const at = new Date(row.lastActivityAt).getTime();
  if (!Number.isFinite(at)) return "No room activity yet";
  const minutes = Math.max(0, Math.round((Date.now() - at) / 60_000));
  const when =
    minutes < 1 ? "just now" : minutes < 60 ? `${minutes}m ago` : minutes < 1440 ? `${Math.round(minutes / 60)}h ago` : `${Math.round(minutes / 1440)}d ago`;
  return row.lastActivityKind === "raid" ? `Last raid ${when}` : `Last chat ${when}`;
};

function formatCount(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function shortCa(ca?: string | null): string {
  if (!ca) return "";
  if (ca.length <= 12) return ca;
  return `${ca.slice(0, 4)}…${ca.slice(-4)}`;
}

export default function RoomJoinedList({
  connected,
  onOpenRoom
}: {
  connected: boolean;
  onOpenRoom: (communityId: string) => void;
}) {
  const [rows, setRows] = useState<JoinedCommunity[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    if (!connected) {
      setRows([]);
      setLoading(false);
      setError("");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/me/communities`, {
        cache: "no-store",
        headers: authHeaders()
      });
      if (res.status === 401) {
        setRows([]);
        setError("Connect a wallet to see rooms you joined.");
        return;
      }
      if (!res.ok) {
        setError("Could not load your communities.");
        setRows([]);
        return;
      }
      const body = (await res.json()) as { communities?: JoinedCommunity[] };
      setRows(Array.isArray(body.communities) ? body.communities : []);
    } catch {
      setError("Could not load your communities.");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [connected]);

  useEffect(() => {
    void load();
  }, [load]);

  function openRoom(row: JoinedCommunity) {
    storeCommunity({
      id: row.id,
      name: row.name,
      ticker: row.ticker,
      chainId: row.chainId,
      contractAddress: row.contractAddress,
      dexUrl: row.dexUrl
    });
    onOpenRoom(row.id);
  }

  async function quickShill(row: JoinedCommunity) {
    if (!row.focus?.postId) {
      setNote(`No live raid in $${row.ticker} — open the room to pick a target.`);
      return;
    }
    setBusyId(row.id);
    setNote("");
    try {
      const result = await runShill({ communityId: row.id, postId: row.focus.postId });
      if (!result.ok) {
        setNote(result.error || `Could not shill $${row.ticker}.`);
        return;
      }
      setNote(
        result.alreadyShilled
          ? `Already shilled $${row.ticker} — open room to paste proof.`
          : `Shilled $${row.ticker} — talk track copied.`
      );
      await load();
    } finally {
      setBusyId(null);
    }
  }

  if (!connected) {
    return (
      <section className="room-lobby" aria-label="Your rooms">
        <header className="room-lobby-header">
          <div className="kicker">room</div>
          <h1 className="room-lobby-title">Your communities</h1>
          <p className="muted room-lobby-lead">
            Connect to see coins you’ve joined, then shill live raids without opening each room.
          </p>
        </header>
        <div className="card room-lobby-gate">
          <ConnectWalletButton />
        </div>
      </section>
    );
  }

  return (
    <section className="room-lobby" aria-label="Your rooms">
      <header className="room-lobby-header">
        <div className="kicker">room</div>
        <h1 className="room-lobby-title">Your communities</h1>
        <p className="muted room-lobby-lead">
          Tap a coin to enter chat. Use <strong>Shill</strong> on a live raid to post without opening the room.
        </p>
      </header>

      {note ? <p className="muted room-lobby-note">{note}</p> : null}

      {loading && rows.length === 0 ? <div className="cl-loading">Loading rooms…</div> : null}
      {error ? <p className="muted">{error}</p> : null}

      {!loading && !error && rows.length === 0 ? (
        <div className="card room-lobby-empty">
          <p>No communities joined yet.</p>
          <Link className="btn" href="/app/leaderboard">
            Find coins on Home
          </Link>
        </div>
      ) : null}

      <div className="room-lobby-list">
        {rows.map((row) => {
          const busy = busyId === row.id;
          const canQuick = Boolean(row.focus?.postId);
          return (
            <article key={row.id} className="room-lobby-row">
              <button
                type="button"
                className="room-lobby-main"
                onClick={() => openRoom(row)}
                aria-label={`Open $${row.ticker} room`}
              >
                {row.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={row.imageUrl} alt="" className="room-lobby-avatar" />
                ) : (
                  <div className="room-lobby-avatar room-lobby-avatar-fallback" aria-hidden>
                    $
                  </div>
                )}
                <div className="room-lobby-copy">
                  <div className="room-lobby-title-row">
                    <span className="room-lobby-ticker">${row.ticker}</span>
                    {row.chainId ? <span className="trend-chain-badge">{row.chainId}</span> : null}
                    {row.focusRaidLive ? <span className="badge paid">Raid live</span> : <span className="badge">No live raid</span>}
                    {(row.unreadCount ?? 0) > 0 ? <span className="badge">{row.unreadCount} unread</span> : null}
                    {row.role === "lead" ? <span className="badge">Lead</span> : null}
                  </div>
                  <div className="room-lobby-name" title={row.name}>
                    {row.name}
                    {row.contractAddress ? (
                      <span className="room-lobby-ca muted" title={row.contractAddress}>
                        {" "}
                        · {shortCa(row.contractAddress)}
                      </span>
                    ) : null}
                  </div>
                  <div className="room-lobby-stats">
                    <span>
                      <em>{formatCount(row.memberCount)}</em> members
                    </span>
                    <span>
                      <em>{formatCount(row.postsShilled)}</em> posts shilled
                    </span>
                    <span>
                      <em>{formatCount(row.shillCount)}</em> total shills
                    </span>
                    <span>
                      <em>{formatCount(row.shills24h)}</em> shills 24h
                    </span>
                    {row.youShillCount > 0 ? (
                      <span>
                        <em>{formatCount(row.youShillCount)}</em> yours
                      </span>
                    ) : null}
                  </div>
                  <div className="room-lobby-focus muted">{activityLabel(row)}</div>
                  {row.focusRaidLive && row.focus ? (
                    <div className="room-lobby-focus muted">
                      Focus @{row.focus.authorHandle}
                    </div>
                  ) : null}
                </div>
              </button>
              <div className="room-lobby-actions">
                <button
                  type="button"
                  className="btn btn-compact"
                  disabled={busy || !canQuick}
                  title={
                    canQuick
                      ? `Shill @${row.focus?.authorHandle}`
                      : "No live raid — open room to pick a target"
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    void quickShill(row);
                  }}
                >
                  {busy ? "…" : "Shill"}
                </button>
                <button
                  type="button"
                  className="btn secondary btn-compact"
                  onClick={(e) => {
                    e.stopPropagation();
                    openRoom(row);
                  }}
                >
                  Open room
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
