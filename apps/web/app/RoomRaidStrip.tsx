"use client";

import { useState } from "react";
import ProofPaste from "./ProofPaste";
import RaidScoreboard from "./RaidScoreboard";
import type { FocusRaid } from "../lib/shillAction";
import { runShill } from "../lib/shillAction";

/**
 * Compact live-raid pin: Join → prove on the same strip.
 * When `sticky`, stays under the top nav while the rest of the room scrolls.
 */
export default function RoomRaidStrip({
  communityId,
  focus,
  onFocusChange,
  onStatus,
  sticky = false
}: {
  communityId: string;
  focus: FocusRaid;
  onFocusChange: (focus: FocusRaid | null) => void;
  onStatus: (message: string) => void;
  sticky?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const youShilled = Boolean(focus.youShilled);

  async function shill() {
    setBusy(true);
    const result = await runShill({ communityId, postId: focus.postId });
    setBusy(false);
    if (!result.ok) {
      onStatus(result.error || "Could not claim this raid.");
      if (result.focus) onFocusChange(result.focus);
      return;
    }
    if (result.focus) onFocusChange(result.focus);
    onStatus(
      result.alreadyShilled
        ? "Already shilled — paste YOUR reply URL below."
        : "Talk track copied. Reply on X, then paste YOUR reply URL."
    );
  }

  return (
    <section
      className={`room-raid-strip${sticky ? " room-raid-sticky" : ""}`}
      aria-label="Live focus raid"
    >
      <div className="room-raid-strip-top">
        <div className="room-raid-strip-title">
          <span className="badge paid">RAID</span>
          <strong>@{focus.authorHandle}</strong>
        </div>
        <RaidScoreboard
          compact
          provedCount={focus.provedCount}
          liveRaiderCount={focus.liveRaiderCount}
          until={focus.until}
        />
      </div>
      {!sticky && focus.text ? <p className="room-raid-text">{focus.text.slice(0, 160)}</p> : null}
      <div className="row room-raid-actions">
        <button className="btn" type="button" disabled={busy} onClick={() => void shill()}>
          {busy ? "…" : youShilled ? "Shill again" : "Join raid"}
        </button>
        <a className="btn secondary" href={focus.url} target="_blank" rel="noreferrer">
          Open X
        </a>
      </div>
      {youShilled ? (
        <div className="room-raid-proof">
          {!focus.youProved ? (
            <p className="room-raid-proof-label muted">Paste YOUR reply URL</p>
          ) : null}
          <ProofPaste
            compact
            communityId={communityId}
            postId={focus.postId}
            youShilled={youShilled}
            youProved={Boolean(focus.youProved)}
            onStatus={onStatus}
          />
        </div>
      ) : null}
    </section>
  );
}
