"use client";

import RoomRaidStrip from "./RoomRaidStrip";
import RoomRaidTargets, { type RaidTarget } from "./RoomRaidTargets";
import type { FocusRaid } from "../lib/shillAction";

type RecentPost = {
  id: string;
  url: string;
  authorHandle: string;
  text?: string | null;
  kind?: string | null;
};

/**
 * Always-visible Raids section above chat: live Join-raid strip, Top 100 targets,
 * or an empty state with recent-post Raid CTAs so the control is never missing.
 */
export default function RoomRaidPanel({
  communityId,
  focus,
  canSteer,
  targets,
  weekKey,
  recentPosts = [],
  postBusy = null,
  onRaidPost,
  onFocusChange,
  onStatus
}: {
  communityId: string;
  focus: FocusRaid | null;
  canSteer: boolean;
  targets: RaidTarget[];
  weekKey?: string;
  recentPosts?: RecentPost[];
  postBusy?: string | null;
  onRaidPost?: (post: RecentPost) => void;
  onFocusChange: (focus: FocusRaid | null) => void;
  onStatus: (message: string) => void;
}) {
  const focusLive = Boolean(focus);
  const showTargets = targets.length > 0 && (!focusLive || canSteer);
  const idlePosts = !focusLive ? recentPosts.slice(0, 4) : [];

  return (
    <section id="room-raids" className="room-raid-panel" aria-label="Raids">
      <div className="room-raid-panel-head">
        <strong>Raids</strong>
        {focusLive ? (
          <span className="badge paid">Live</span>
        ) : showTargets ? (
          <span className="badge">{targets.length} targets</span>
        ) : (
          <span className="muted room-raid-panel-hint">Start one</span>
        )}
      </div>

      {focus && (
        <RoomRaidStrip
          communityId={communityId}
          focus={focus}
          canSteer={canSteer}
          onFocusChange={onFocusChange}
          onStatus={onStatus}
        />
      )}

      {showTargets && (
        <RoomRaidTargets
          communityId={communityId}
          targets={targets}
          weekKey={weekKey}
          focusLive={focusLive}
          canSteer={canSteer}
          onFocusChange={onFocusChange}
          onStatus={onStatus}
        />
      )}

      {!focusLive && !showTargets && idlePosts.length > 0 && onRaidPost && (
        <div className="room-raid-empty">
          <p className="muted room-raid-empty-copy">
            No Top 100 targets yet — raid a recent post to start the room focus.
          </p>
          <div className="room-raid-empty-list">
            {idlePosts.map((post) => (
              <article key={post.id} className="room-target-row">
                <div className="room-target-meta">
                  <strong>@{post.authorHandle}</strong>
                </div>
                {post.text ? <p className="room-x-body">{post.text.slice(0, 120)}</p> : null}
                <div className="row">
                  <button
                    type="button"
                    className="btn btn-compact"
                    disabled={postBusy === post.id}
                    onClick={() => onRaidPost(post)}
                  >
                    {postBusy === post.id ? "…" : "Start raid"}
                  </button>
                  <a className="btn secondary btn-compact" href={post.url} target="_blank" rel="noreferrer">
                    Open X
                  </a>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {!focusLive && !showTargets && idlePosts.length === 0 && (
        <div className="room-raid-empty">
          <p className="muted room-raid-empty-copy">
            No live raid yet. When a Top 100 KOL posts (or someone pastes an X link), Start raid here —
            then everyone taps Join raid.
          </p>
        </div>
      )}
    </section>
  );
}
