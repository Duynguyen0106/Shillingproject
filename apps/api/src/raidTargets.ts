import { PrismaClient } from "@prisma/client";
import { GLOBAL_KOL_CAP } from "./globalKolFeed";
import { isoWeekKey, listWeeklyKols } from "./kolWeek";
import { mentionMatches } from "./xfeed";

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

/**
 * Build raid targets for a community war room:
 * 1) Community FeedPosts from weekly Top 100 authors
 * 2) GlobalKolPosts that mention this mint's ticker/CA (not yet in feed)
 */
export async function listRaidTargets(
  prisma: PrismaClient,
  community: { id: string; ticker: string; contractAddress?: string | null },
  opts?: { limit?: number }
): Promise<{ weekKey: string; targets: RaidTarget[] }> {
  const limit = Math.min(Math.max(opts?.limit ?? 20, 1), 40);
  const directory = await listWeeklyKols(prisma);
  const weekKey = directory.weekKey || isoWeekKey();
  const topHandles = new Map(
    directory.kols
      .filter((k) => k.handle)
      .map((k) => [k.handle.toLowerCase(), { rank: k.rank ?? null, followers: k.followers ?? null }])
  );

  const handles = [...topHandles.keys()];
  const targets: RaidTarget[] = [];
  const seenUrls = new Set<string>();

  if (handles.length) {
    const feedPosts = await prisma.feedPost.findMany({
      where: {
        communityId: community.id,
        authorHandle: { in: handles }
      },
      orderBy: { postedAt: "desc" },
      take: limit * 2,
      select: {
        id: true,
        url: true,
        authorHandle: true,
        text: true,
        authorFollowers: true,
        postedAt: true
      }
    });

    for (const post of feedPosts) {
      const handle = post.authorHandle.toLowerCase();
      const meta = topHandles.get(handle);
      if (!meta || seenUrls.has(post.url)) continue;
      seenUrls.add(post.url);
      targets.push({
        source: "feed",
        url: post.url,
        authorHandle: handle,
        rank: meta.rank,
        text: post.text || "",
        feedPostId: post.id,
        globalKolPostId: null,
        followers: post.authorFollowers || meta.followers,
        postedAt: post.postedAt.toISOString(),
        mentionsMint: mentionMatches(post.text || "", community.ticker, community.contractAddress)
      });
      if (targets.length >= limit) break;
    }
  }

  if (targets.length < limit) {
    const globalPosts = await prisma.globalKolPost.findMany({
      where: {
        authorHandle: handles.length ? { in: handles } : undefined,
        globalKol: { active: true, rank: { not: null } }
      },
      orderBy: { postedAt: "desc" },
      take: 80,
      select: {
        id: true,
        url: true,
        authorHandle: true,
        text: true,
        authorFollowers: true,
        postedAt: true,
        globalKol: { select: { rank: true, followers: true } }
      }
    });

    for (const post of globalPosts) {
      if (seenUrls.has(post.url)) continue;
      const mentions = mentionMatches(post.text || "", community.ticker, community.contractAddress);
      // Prefer mint mentions; if we still have room and few targets, include recent Top 100 posts.
      if (!mentions && targets.length >= Math.min(8, limit)) continue;
      seenUrls.add(post.url);
      const handle = post.authorHandle.toLowerCase();
      targets.push({
        source: "global",
        url: post.url,
        authorHandle: handle,
        rank: post.globalKol?.rank ?? topHandles.get(handle)?.rank ?? null,
        text: post.text || "",
        feedPostId: null,
        globalKolPostId: post.id,
        followers: post.authorFollowers || post.globalKol?.followers || null,
        postedAt: post.postedAt.toISOString(),
        mentionsMint: mentions
      });
      if (targets.length >= limit) break;
    }
  }

  // Mentions first, then rank, then recency
  targets.sort((a, b) => {
    if (a.mentionsMint !== b.mentionsMint) return a.mentionsMint ? -1 : 1;
    const ra = a.rank ?? GLOBAL_KOL_CAP + 1;
    const rb = b.rank ?? GLOBAL_KOL_CAP + 1;
    if (ra !== rb) return ra - rb;
    return Date.parse(b.postedAt) - Date.parse(a.postedAt);
  });

  return { weekKey, targets: targets.slice(0, limit) };
}
