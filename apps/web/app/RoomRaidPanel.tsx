"use client";

import { FormEvent, useState } from "react";
import RoomRaidTargets, { type RaidTarget } from "./RoomRaidTargets";
import { startRaidFromXUrl } from "../lib/raidStart";
import type { FocusRaid } from "../lib/shillAction";
import { clearFocus } from "../lib/shillAction";

type RecentPost = {
  id: string;
  url: string;
  authorHandle: string;
  text?: string | null;
  kind?: string | null;
};

/**
 * Raids section above chat.
 * Idle: paste / Top 100 / recent posts to start a raid.
 * Live: strip lives in the sticky pin; this panel collapses to Raid options (steer).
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
  onStatus,
  status = ""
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
  status?: string;
}) {
  const [pasteUrl, setPasteUrl] = useState("");
  const [pasteBusy, setPasteBusy] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);
  const focusLive = Boolean(focus);
  const canPaste = !focusLive || canSteer;
  const showTargets = targets.length > 0 && (!focusLive || canSteer);
  const idlePosts = !focusLive ? recentPosts.slice(0, 4) : [];
  const hasSteerOptions = focusLive && (canPaste || canSteer || showTargets);

  async function submitPaste(event: FormEvent) {
    event.preventDefault();
    if (!pasteUrl.trim() || pasteBusy) return;
    setPasteBusy(true);
    const result = await startRaidFromXUrl({
      communityId,
      raw: pasteUrl,
      enroll: true
    });
    setPasteBusy(false);
    if (result.focus) onFocusChange(result.focus);
    if (!result.ok) {
      onStatus(result.error || "Could not start the raid from that link.");
      return;
    }
    setPasteUrl("");
    onStatus(
      result.enrolled
        ? "Raid live — talk track copied. Reply on X, then paste YOUR reply URL."
        : result.error || "Raid live — tap Join raid."
    );
  }

  async function clear() {
    setClearBusy(true);
    const result = await clearFocus(communityId);
    setClearBusy(false);
    if (!result.ok) {
      onStatus(result.error || "Could not clear the raid.");
      return;
    }
    onFocusChange(null);
    onStatus("Focus raid cleared.");
  }

  const pasteForm = canPaste ? (
    <form className="room-raid-paste" onSubmit={(e) => void submitPaste(e)}>
      <label className="room-raid-paste-label" htmlFor="room-raid-x-url">
        {focusLive ? "Retarget with an X link" : "Paste an X post to raid"}
      </label>
      <div className="room-raid-paste-row">
        <input
          id="room-raid-x-url"
          className="input"
          value={pasteUrl}
          onChange={(e) => setPasteUrl(e.target.value)}
          placeholder="https://x.com/user/status/…"
          aria-label="X status URL to raid"
          disabled={pasteBusy}
        />
        <button className="btn btn-compact" type="submit" disabled={pasteBusy || !pasteUrl.trim()}>
          {pasteBusy ? "…" : focusLive ? "Retarget" : "Start raid"}
        </button>
      </div>
    </form>
  ) : null;

  /* Live raid: pin owns Join/proof — panel is steer-only options (or status). */
  if (focusLive) {
    if (!status && !hasSteerOptions) return null;
    return (
      <section
        id="room-raids"
        className="room-raid-panel room-raid-panel-live room-raid-panel-options"
        aria-label="Raids"
      >
        {status ? (
          <p
            className={`room-raid-status${/connect|sign in|session expired|failed|could not/i.test(status) ? " room-raid-status-warn" : ""}`}
            role="status"
          >
            {status}
          </p>
        ) : null}

        {hasSteerOptions ? (
          <details className="room-raid-retarget room-raid-options">
            <summary>Raid options</summary>
            <div className="room-raid-options-body">
              {canSteer ? (
                <button
                  className="btn secondary btn-compact"
                  type="button"
                  disabled={clearBusy}
                  onClick={() => void clear()}
                >
                  {clearBusy ? "…" : "Clear raid"}
                </button>
              ) : null}
              {pasteForm}
              {showTargets ? (
                <RoomRaidTargets
                  communityId={communityId}
                  targets={targets}
                  weekKey={weekKey}
                  focusLive={focusLive}
                  canSteer={canSteer}
                  onFocusChange={onFocusChange}
                  onStatus={onStatus}
                />
              ) : null}
            </div>
          </details>
        ) : null}
      </section>
    );
  }

  return (
    <section id="room-raids" className="room-raid-panel" aria-label="Raids">
      <div className="room-raid-panel-head">
        <strong>Raids</strong>
        {showTargets ? (
          <span className="badge">{targets.length} targets</span>
        ) : (
          <span className="muted room-raid-panel-hint">Start one</span>
        )}
      </div>

      {status ? (
        <p
          className={`room-raid-status${/connect|sign in|session expired|failed|could not/i.test(status) ? " room-raid-status-warn" : ""}`}
          role="status"
        >
          {status}
        </p>
      ) : null}

      {pasteForm}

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

      {idlePosts.length > 0 && onRaidPost && (
        <div className="room-raid-empty">
          <p className="muted room-raid-empty-copy">Or start from a recent post:</p>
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
    </section>
  );
}
