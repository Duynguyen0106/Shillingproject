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
  // Empty list = silence (no instructional walls that push chat away).
  if (targets.length === 0) return null;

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
        onStatus(`Raid live — reply to @${target.authorHandle}.`);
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
      onStatus(`Raid live — reply to @${target.authorHandle}.`);
    } catch {
      onStatus("Could not start the raid.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <details className="room-raid-targets" aria-label="Top 100 raid targets" open={!focusLive}>
      <summary>
        {focusLive ? "Next targets" : "Top 100 targets"}
        {weekKey ? ` · ${weekKey}` : ""} · {targets.length}
      </summary>
      <div className="room-targets-list">
        {targets.map((target) => {
          const key = target.feedPostId || target.url;
          return (
            <article key={key} className="room-target-row">
              <div className="room-target-meta">
                {typeof target.rank === "number" && <span className="badge">#{target.rank}</span>}
                <strong>@{target.authorHandle}</strong>
                {target.mentionsMint && <span className="badge ok">mint</span>}
              </div>
              {target.text ? <p className="room-x-body">{target.text.slice(0, 140)}</p> : null}
              <div className="row">
                <button
                  type="button"
                  className="btn btn-compact"
                  disabled={busyId === key}
                  onClick={() => void raidThis(target)}
                >
                  {busyId === key ? "…" : focusLive ? "Retarget" : "Raid"}
                </button>
                <a className="btn secondary btn-compact" href={target.url} target="_blank" rel="noreferrer">
                  Open
                </a>
              </div>
            </article>
          );
        })}
      </div>
    </details>
  );
}
