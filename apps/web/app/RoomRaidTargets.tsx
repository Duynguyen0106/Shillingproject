"use client";

import { useState } from "react";
import { API_BASE } from "../lib/config";
import { authHeaders } from "../lib/session";
import type { FocusRaid } from "../lib/shillAction";
import { runFocus } from "../lib/shillAction";

export type RaidTarget = {
  source: "feed" | "global";
  url: string;
  authorHandle: string;
  rank: number | null;
  text: string;
  feedPostId: string | null;
  globalKolPostId: string | null;
  followers: number | null;
  postedAt: string;
  mentionsMint: boolean;
};

export default function RoomRaidTargets({
  communityId,
  targets,
  weekKey,
  focusLive,
  canSteer,
  onFocusChange,
  onStatus
}: {
  communityId: string;
  targets: RaidTarget[];
  weekKey?: string;
  focusLive: boolean;
  canSteer: boolean;
  onFocusChange: (focus: FocusRaid | null) => void;
  onStatus: (message: string) => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);

  if (focusLive && !canSteer) return null;

  async function raidThis(target: RaidTarget) {
    const key = target.feedPostId || target.url;
    setBusyId(key);
    try {
      if (target.feedPostId && !focusLive) {
        const result = await runFocus({ communityId, postId: target.feedPostId });
        if (!result.ok) {
          onStatus(result.error || "Could not start the raid.");
          return;
        }
        if (result.focus) onFocusChange(result.focus);
        onStatus(`Raid live — everyone reply to @${target.authorHandle}.`);
        return;
      }

      const res = await fetch(`${API_BASE}/communities/${communityId}/raid/start`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          feedPostId: target.feedPostId || undefined,
          url: target.feedPostId ? undefined : target.url,
          authorHandle: target.authorHandle,
          text: target.text
        })
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        onStatus(body.error || "Could not start the raid.");
        if (body.focus) onFocusChange(body.focus);
        return;
      }
      if (body.focus) onFocusChange(body.focus);
      onStatus(`Raid live — everyone reply to @${target.authorHandle}.`);
    } catch {
      onStatus("Could not start the raid.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="room-raid-targets" aria-label="Raid targets">
      <div className="room-section-head">
        <h2>{focusLive ? "Retarget raid" : "Raid a Top 100 KOL"}</h2>
        <p className="muted">
          {focusLive
            ? "Lead only — move the room onto a new tweet."
            : "Pick one tweet. The room stacks replies there — Telegram-style, but aimed at weekly Top 100."}
          {weekKey ? ` · ${weekKey}` : ""}
        </p>
      </div>
      {targets.length === 0 ? (
        <p className="muted">
          No Top 100 targets yet. Share an X URL from the feed, or wait for a KOL mention of this mint.
        </p>
      ) : (
        <div className="room-targets-list">
          {targets.map((target) => {
            const key = target.feedPostId || target.url;
            return (
              <article key={key} className="room-target-row">
                <div className="room-target-meta">
                  {typeof target.rank === "number" && (
                    <span className="badge">#{target.rank}</span>
                  )}
                  <strong>@{target.authorHandle}</strong>
                  {target.mentionsMint && <span className="badge ok">mentions mint</span>}
                  <span className="muted">{new Date(target.postedAt).toLocaleString()}</span>
                </div>
                {target.text ? <p className="room-x-body">{target.text}</p> : null}
                <div className="row">
                  <button
                    type="button"
                    className="btn"
                    disabled={busyId === key}
                    onClick={() => void raidThis(target)}
                  >
                    {busyId === key ? "Starting…" : focusLive ? "Retarget here" : "Raid this"}
                  </button>
                  <a className="btn secondary btn-compact" href={target.url} target="_blank" rel="noreferrer">
                    Open on X
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
