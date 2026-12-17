"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { API_BASE } from "../lib/config";
import { authHeaders } from "../lib/session";
import { formatRemaining } from "../lib/missionTime";
import { PROOF_EVENT, SHILL_EVENT } from "../lib/shillAction";

type Quest = {
  id: string;
  date: string;
  questType: string;
  description: string;
  pointBonus: number;
  completed: boolean;
};

type Mission = {
  id: string;
  title: string;
  description: string;
  priority: string;
  urgency: number;
  status: string;
  claimsCount?: number;
  checkInCount?: number;
  remainingMs?: number | null;
};

type ShillItem = {
  id: string;
  you?: boolean;
  at?: string;
  post?: {
    id: string;
    url?: string;
    authorHandle?: string;
  };
};

function cleanMissionTitle(title: string): string {
  return title.replace(/^pulse:[^\s]+/i, "Daily pulse").replace(/:\d{4}-\d{2}-\d{2}$/, "");
}

function questLabel(type: string): string {
  if (type === "shill") return "Shill";
  if (type === "proof") return "Proof";
  if (type === "focus") return "Focus raid";
  if (type === "checkin") return "Check-in";
  return type || "Quest";
}

function timeAgo(iso?: string): string {
  if (!iso) return "";
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "";
  const m = Math.floor(ms / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export default function RoomShillTrack({
  communityId,
  connected,
  onStatus
}: {
  communityId: string;
  connected: boolean;
  onStatus?: (message: string) => void;
}) {
  const [quest, setQuest] = useState<Quest | null>(null);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [myShills, setMyShills] = useState<ShillItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [completing, setCompleting] = useState(false);

  const load = useCallback(async () => {
    if (!communityId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const headers = authHeaders();
      const [questRes, missionRes, feedRes] = await Promise.all([
        fetch(`${API_BASE}/communities/${communityId}/daily-quest`, { headers }),
        fetch(`${API_BASE}/communities/${communityId}/missions?status=active`, { headers }),
        fetch(`${API_BASE}/communities/${communityId}/feed`, { headers })
      ]);
      if (questRes.ok) {
        setQuest((await questRes.json()) as Quest);
      } else {
        setQuest(null);
      }
      if (missionRes.ok) {
        const body = (await missionRes.json()) as Mission[];
        setMissions(Array.isArray(body) ? body.slice(0, 5) : []);
      } else {
        setMissions([]);
      }
      if (feedRes.ok) {
        const body = (await feedRes.json()) as { shillHistory?: ShillItem[] };
        const mine = (body.shillHistory || []).filter((s) => s.you).slice(0, 8);
        setMyShills(mine);
      } else {
        setMyShills([]);
      }
    } catch {
      /* keep last good state */
    } finally {
      setLoading(false);
    }
  }, [communityId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onShill = () => {
      void load();
    };
    window.addEventListener(SHILL_EVENT, onShill);
    window.addEventListener(PROOF_EVENT, onShill);
    return () => {
      window.removeEventListener(SHILL_EVENT, onShill);
      window.removeEventListener(PROOF_EVENT, onShill);
    };
  }, [load]);

  async function completeQuest() {
    if (!communityId || !connected || completing) return;
    setCompleting(true);
    try {
      const res = await fetch(`${API_BASE}/communities/${communityId}/daily-quest/complete`, {
        method: "POST",
        headers: authHeaders()
      });
      const body = (await res.json().catch(() => ({}))) as { pointsAwarded?: number; error?: string };
      if (!res.ok) {
        onStatus?.(body.error || "Could not complete quest.");
        return;
      }
      onStatus?.(`Daily quest done — +${body.pointsAwarded ?? 0} pts.`);
      await load();
    } catch {
      onStatus?.("Could not complete quest.");
    } finally {
      setCompleting(false);
    }
  }

  const openCount = missions.length;
  const shillCount = myShills.length;
  const questDone = Boolean(quest?.completed);

  return (
    <details className="room-shill-track">
      <summary>
        <span>Shill track</span>
        <span className="room-shill-track-meta">
          {quest ? (questDone ? "Quest ✓" : "Quest open") : null}
          {openCount > 0 ? ` · ${openCount} mission${openCount === 1 ? "" : "s"}` : null}
          {shillCount > 0 ? ` · ${shillCount} shill${shillCount === 1 ? "" : "s"}` : null}
        </span>
      </summary>

      {loading && <p className="muted room-shill-track-empty">Loading track…</p>}

      {!loading && (
        <div className="room-shill-track-body">
          {quest && (
            <div className={`room-track-card${questDone ? " done" : ""}`}>
              <div className="room-track-card-top">
                <span className="badge">Daily · {questLabel(quest.questType)}</span>
                <span className="muted">+{quest.pointBonus} pts</span>
              </div>
              <p className="room-track-copy">{quest.description}</p>
              {questDone ? (
                <p className="muted room-track-done">Done for today</p>
              ) : (
                <button
                  type="button"
                  className="btn btn-compact"
                  disabled={!connected || completing}
                  onClick={() => void completeQuest()}
                >
                  {!connected ? "Connect to claim" : completing ? "…" : "Mark complete"}
                </button>
              )}
            </div>
          )}

          {missions.length > 0 && (
            <div className="room-track-block">
              <div className="room-track-heading">Missions</div>
              <ul className="room-track-list">
                {missions.map((m) => (
                  <li key={m.id}>
                    <div className="room-track-row">
                      <div className="room-track-row-copy">
                        <strong>{cleanMissionTitle(m.title)}</strong>
                        <span className="muted">
                          {m.claimsCount ?? 0} claims
                          {typeof m.checkInCount === "number" ? ` · ${m.checkInCount} in` : ""}
                          {typeof m.remainingMs === "number"
                            ? ` · ${formatRemaining(m.remainingMs)}`
                            : ""}
                        </span>
                      </div>
                      <Link className="btn secondary btn-compact" href={`/app/missions/${m.id}`}>
                        Open
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="room-track-block">
            <div className="room-track-heading">Your shills</div>
            {myShills.length === 0 ? (
              <p className="muted room-shill-track-empty">
                No shills yet — raid a target above, then track them here.
              </p>
            ) : (
              <ul className="room-track-list">
                {myShills.map((s) => (
                  <li key={s.id}>
                    <div className="room-track-row">
                      <div className="room-track-row-copy">
                        <strong>
                          {s.post?.authorHandle ? `@${s.post.authorHandle}` : "Raid post"}
                        </strong>
                        <span className="muted">{timeAgo(s.at)}</span>
                      </div>
                      {s.post?.url ? (
                        <a
                          className="btn secondary btn-compact"
                          href={s.post.url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open
                        </a>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </details>
  );
}
