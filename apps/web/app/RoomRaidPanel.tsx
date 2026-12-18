"use client";

import RoomRaidStrip from "./RoomRaidStrip";
import RoomRaidTargets, { type RaidTarget } from "./RoomRaidTargets";
import type { FocusRaid } from "../lib/shillAction";

/**
 * Single raid composition above chat: live Join-raid strip + collapsed Top-100 targets.
 */
export default function RoomRaidPanel({
  communityId,
  focus,
  canSteer,
  targets,
  weekKey,
  onFocusChange,
  onStatus
}: {
  communityId: string;
  focus: FocusRaid | null;
  canSteer: boolean;
  targets: RaidTarget[];
  weekKey?: string;
  onFocusChange: (focus: FocusRaid | null) => void;
  onStatus: (message: string) => void;
}) {
  const focusLive = Boolean(focus);
  const showTargets = targets.length > 0 && (!focusLive || canSteer);

  if (!focus && !showTargets) return null;

  return (
    <section className="room-raid-panel" aria-label="Raid panel">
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
    </section>
  );
}
