"use client";

import { useState } from "react";
import ProofPaste from "./ProofPaste";
import RaidScoreboard from "./RaidScoreboard";
import type { FocusRaid } from "../lib/shillAction";
import { clearFocus, runShill } from "../lib/shillAction";

export default function RoomRaidStrip({
  communityId,
  focus,
  canSteer,
  onFocusChange,
  onStatus
}: {
  communityId: string;
  focus: FocusRaid;
  canSteer: boolean;
  onFocusChange: (focus: FocusRaid | null) => void;
  onStatus: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);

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
        : "Talk track copied. Reply on X, then paste YOUR status URL."
    );
  }

  async function clear() {
    setBusy(true);
    const result = await clearFocus(communityId);
    setBusy(false);
    if (!result.ok) {
      onStatus(result.error || "Could not clear the raid.");
      return;
    }
    onFocusChange(null);
    onStatus("Focus raid cleared.");
  }

  return (
    <section className="room-raid-strip" aria-label="Live focus raid">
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
      {focus.text ? <p className="room-raid-text">{focus.text.slice(0, 160)}</p> : null}
      <div className="row room-raid-actions">
        <button className="btn btn-compact" type="button" disabled={busy} onClick={() => void shill()}>
          {busy ? "…" : focus.youShilled ? "Shill again" : "Join raid"}
        </button>
        <a className="btn secondary btn-compact" href={focus.url} target="_blank" rel="noreferrer">
          Open X
        </a>
        {canSteer && (
          <button className="btn secondary btn-compact" type="button" disabled={busy} onClick={() => void clear()}>
            Clear
          </button>
        )}
      </div>
      <ProofPaste
        compact
        communityId={communityId}
        postId={focus.postId}
        youShilled={Boolean(focus.youShilled)}
        youProved={Boolean(focus.youProved)}
        onStatus={onStatus}
      />
    </section>
  );
}
