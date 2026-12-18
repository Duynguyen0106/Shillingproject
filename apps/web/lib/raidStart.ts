import { API_BASE } from "./config";
import { authHeaders } from "./session";
import { extractXStatusUrl } from "./playbook";
import { runShill, type FocusRaid } from "./shillAction";

export type RaidStartResult = {
  ok: boolean;
  error?: string;
  focus?: FocusRaid | null;
  enrolled?: boolean;
};

/**
 * Start (or retarget) a focus raid from a pasted X status URL, then enroll the actor.
 */
export async function startRaidFromXUrl(input: {
  communityId: string;
  raw: string;
  enroll?: boolean;
}): Promise<RaidStartResult> {
  const url = extractXStatusUrl(input.raw);
  if (!url) {
    return { ok: false, error: "Paste an X status URL like https://x.com/user/status/123" };
  }

  try {
    const res = await fetch(`${API_BASE}/communities/${input.communityId}/raid/start`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ url })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        error: body.error || "Could not start the raid from that link.",
        focus: body.focus ?? null
      };
    }

    let focus = (body.focus as FocusRaid | null) ?? null;
    const postId = focus?.postId || body.post?.id;
    if (input.enroll !== false && postId) {
      const shill = await runShill({ communityId: input.communityId, postId });
      if (shill.focus) focus = shill.focus;
      if (!shill.ok) {
        return {
          ok: true,
          focus,
          enrolled: false,
          error: shill.error || "Raid live — tap Join raid to enroll."
        };
      }
      return { ok: true, focus, enrolled: true };
    }
    return { ok: true, focus, enrolled: false };
  } catch {
    return { ok: false, error: "Could not start the raid from that link." };
  }
}
