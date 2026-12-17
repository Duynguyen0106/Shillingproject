export const FOCUS_RAID_MS = 2 * 60 * 60 * 1000;

export type FocusCaller = {
  wallet: string;
  displayName?: string | null;
};

export type FocusPost = {
  id: string;
  url: string;
  authorHandle: string;
  text?: string | null;
  kind?: string | null;
  missionId?: string | null;
};

export type FocusState = {
  postId: string;
  url: string;
  authorHandle: string;
  text: string;
  kind?: string | null;
  at: string;
  until: string;
  by: { wallet: string; displayName: string | null } | null;
  missionId?: string | null;
  remainingMs: number;
};

export function focusUntil(focusAt: Date | string, windowMs = FOCUS_RAID_MS): Date {
  return new Date(new Date(focusAt).getTime() + windowMs);
}

export function isFocusLive(
  input: { focusPostId?: string | null; focusAt?: Date | string | null },
  now = Date.now(),
  windowMs = FOCUS_RAID_MS
): boolean {
  if (!input.focusPostId || !input.focusAt) return false;
  return focusUntil(input.focusAt, windowMs).getTime() >= now;
}

/** Soft lead override: CTO lead or vacant seat can retarget/clear a live raid. */
export function canSteerFocus(input: { isLead: boolean; seatVacant?: boolean }): boolean {
  return input.isLead || Boolean(input.seatVacant);
}

/**
 * Soft start: any joined member may set focus when no raid is live.
 * While live, only the lead (or vacant seat) may retarget or clear.
 */
export function focusChangeAllowed(input: {
  action: "set" | "clear";
  isLead: boolean;
  seatVacant?: boolean;
  live: boolean;
  currentPostId?: string | null;
  nextPostId?: string | null;
}): { ok: true } | { ok: false; error: string } {
  const steers = canSteerFocus(input);
  if (input.action === "clear") {
    if (!input.live) return { ok: true };
    if (!steers) return { ok: false, error: "Only the CTO lead can clear the focus raid." };
    return { ok: true };
  }
  // Idle room — any member can start ("Raid this").
  if (!input.live) return { ok: true };
  if (input.nextPostId && input.currentPostId === input.nextPostId) return { ok: true };
  if (!steers) {
    return { ok: false, error: "Focus raid is live. Keep shilling that tweet — only the CTO lead can retarget." };
  }
  return { ok: true };
}

export function shillAllowedDuringFocus(input: {
  live: boolean;
  focusPostId?: string | null;
  postId: string;
}): { ok: true } | { ok: false; error: string } {
  if (!input.live || !input.focusPostId || input.focusPostId === input.postId) return { ok: true };
  return { ok: false, error: "Focus raid is live. Shill that tweet so replies stack in one thread." };
}

export function serializeFocus(input: {
  focusPostId?: string | null;
  focusAt?: Date | string | null;
  post?: FocusPost | null;
  by?: FocusCaller | null;
}, now = Date.now(), windowMs = FOCUS_RAID_MS): FocusState | null {
  if (!isFocusLive(input, now, windowMs) || !input.post || !input.focusAt) return null;
  const until = focusUntil(input.focusAt, windowMs);
  return {
    postId: input.post.id,
    url: input.post.url,
    authorHandle: input.post.authorHandle,
    text: input.post.text ?? "",
    kind: input.post.kind ?? null,
    at: new Date(input.focusAt).toISOString(),
    until: until.toISOString(),
    by: input.by ? { wallet: input.by.wallet, displayName: input.by.displayName ?? null } : null,
    missionId: input.post.missionId ?? null,
    remainingMs: Math.max(0, until.getTime() - now)
  };
}
