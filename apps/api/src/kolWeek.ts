import type { PrismaClient } from "@prisma/client";
import { ensureGlobalKolsSeeded, GLOBAL_KOL_CAP } from "./globalKolFeed";
import { configuredFeedProvider, fetchUserProfile } from "./xfeed";

export { GLOBAL_KOL_CAP };

/** ISO week key like 2026-W51 (UTC). */
export function isoWeekKey(date = new Date()): string {
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((target.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${target.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** True when this week's ranks exist but profiles/scores never landed. */
export function weeklyRankNeedsRefresh(input: {
  weekKey?: string | null;
  currentWeek: string;
  scores: number[];
  followers: Array<number | null | undefined>;
}): boolean {
  if (!input.scores.length) return true;
  if (input.weekKey !== input.currentWeek) return true;
  if (input.scores.every((score) => !score)) return true;
  if (input.followers.every((count) => count == null || count === 0)) return true;
  return false;
}

export function attentionScoreFromSignals(input: {
  followers: number;
  likeCount: number;
  replyCount: number;
  retweetCount: number;
  quoteCount: number;
  viewCount: number;
  postCount: number;
}): number {
  const social =
    input.likeCount +
    input.replyCount * 2 +
    input.retweetCount * 3 +
    input.quoteCount * 3 +
    Math.floor(input.viewCount / 100);
  return Math.max(0, Math.round(input.followers * 0.01 + social + input.postCount * 25));
}

const PROFILE_HYDRATE_CONCURRENCY = 4;
let hydrateInFlight: Promise<number> | null = null;

async function mapPool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const idx = next++;
      await fn(items[idx]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
}

/** Fill missing follower counts from the X profile provider. Failed lookups stay unchanged. */
export async function hydrateKolProfiles(
  prisma: PrismaClient,
  kols?: Array<{
    id: string;
    handle: string;
    displayName: string | null;
    bio: string | null;
    profileImageUrl: string | null;
    followers: number | null;
    following: number | null;
    statusesCount: number | null;
    verified: boolean;
    xUserId: string | null;
  }>
): Promise<number> {
  if (configuredFeedProvider() === "none") return 0;
  if (hydrateInFlight) return hydrateInFlight;
  hydrateInFlight = (async () => {
    const rows =
      kols ??
      (await prisma.globalKol.findMany({
        where: { active: true },
        take: GLOBAL_KOL_CAP * 2
      }));
    const missing = rows.filter((kol) => kol.followers == null);
    let updated = 0;
    await mapPool(missing, PROFILE_HYDRATE_CONCURRENCY, async (kol) => {
      const profile = await fetchUserProfile(kol.handle).catch(() => null);
      if (!profile || profile.followers == null) return;
      await prisma.globalKol.update({
        where: { id: kol.id },
        data: {
          displayName: profile.displayName ?? kol.displayName,
          bio: profile.bio ?? kol.bio,
          profileImageUrl: profile.profileImageUrl ?? kol.profileImageUrl,
          followers: profile.followers,
          following: profile.following ?? kol.following,
          statusesCount: profile.statusesCount ?? kol.statusesCount,
          verified: profile.verified ?? kol.verified,
          xUserId: profile.xUserId ?? kol.xUserId,
          lastFetchedAt: new Date()
        }
      });
      updated += 1;
    });
    return updated;
  })().finally(() => {
    hydrateInFlight = null;
  });
  return hydrateInFlight;
}

/**
 * Weekly refresh: re-seed list, refresh profiles when possible, score attention from
 * followers + recent GlobalKolPost engagement, assign ranks 1..100.
 */
export async function refreshWeeklyKolDirectory(prisma: PrismaClient) {
  await ensureGlobalKolsSeeded(prisma).catch(() => 0);
  const weekKey = isoWeekKey();
  const since = new Date(Date.now() - 7 * 24 * 60 * 60_000);
  const provider = configuredFeedProvider();

  const kols = await prisma.globalKol.findMany({
    where: { active: true },
    take: GLOBAL_KOL_CAP * 2
  });

  if (provider !== "none") {
    await hydrateKolProfiles(prisma, kols);
  }

  const refreshed = await prisma.globalKol.findMany({
    where: { active: true },
    include: {
      posts: {
        where: { postedAt: { gte: since } },
        select: {
          likeCount: true,
          replyCount: true,
          retweetCount: true,
          quoteCount: true,
          viewCount: true
        }
      }
    },
    take: GLOBAL_KOL_CAP * 2
  });

  const scored = refreshed.map((kol) => {
    const posts = kol.posts;
    const likeCount = posts.reduce((s, p) => s + p.likeCount, 0);
    const replyCount = posts.reduce((s, p) => s + p.replyCount, 0);
    const retweetCount = posts.reduce((s, p) => s + p.retweetCount, 0);
    const quoteCount = posts.reduce((s, p) => s + p.quoteCount, 0);
    const viewCount = posts.reduce((s, p) => s + p.viewCount, 0);
    const score = attentionScoreFromSignals({
      followers: kol.followers ?? 0,
      likeCount,
      replyCount,
      retweetCount,
      quoteCount,
      viewCount,
      postCount: posts.length
    });
    return { id: kol.id, score };
  });

  scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  const top = scored.slice(0, GLOBAL_KOL_CAP);

  await prisma.$transaction([
    prisma.globalKol.updateMany({
      where: { active: true },
      data: { rank: null }
    }),
    ...top.map((row, idx) =>
      prisma.globalKol.update({
        where: { id: row.id },
        data: {
          attentionScore: row.score,
          rank: idx + 1,
          weekKey
        }
      })
    )
  ]);

  return { weekKey, ranked: top.length, provider };
}

const WEEK_MS = 7 * 24 * 60 * 60_000;

async function loadRankedKols(prisma: PrismaClient) {
  const since = new Date(Date.now() - WEEK_MS);
  return prisma.globalKol.findMany({
    where: { active: true, rank: { not: null } },
    orderBy: [{ rank: "asc" }, { handle: "asc" }],
    take: GLOBAL_KOL_CAP,
    include: {
      posts: {
        where: { postedAt: { gte: since } },
        select: { postedAt: true },
        orderBy: { postedAt: "desc" }
      }
    }
  });
}

export async function listWeeklyKols(prisma: PrismaClient) {
  await ensureGlobalKolsSeeded(prisma).catch(() => 0);
  const weekKey = isoWeekKey();
  let kols = await loadRankedKols(prisma);
  const stale = weeklyRankNeedsRefresh({
    weekKey: kols[0]?.weekKey,
    currentWeek: weekKey,
    scores: kols.map((k) => k.attentionScore ?? 0),
    followers: kols.map((k) => k.followers)
  });
  if (kols.some((k) => k.followers == null)) {
    await hydrateKolProfiles(prisma).catch(() => 0);
    kols = await loadRankedKols(prisma);
  }
  if (kols.length === 0 || stale) {
    await refreshWeeklyKolDirectory(prisma).catch(() => null);
    kols = await loadRankedKols(prisma);
  }
  if (kols.length === 0) {
    const fallback = await prisma.globalKol.findMany({
      where: { active: true },
      orderBy: [{ followers: "desc" }, { handle: "asc" }],
      take: GLOBAL_KOL_CAP
    });
    return {
      weekKey: fallback[0]?.weekKey || weekKey,
      updatedAt: fallback.reduce((max, k) => {
        const t = k.lastFetchedAt?.getTime() ?? 0;
        return t > max ? t : max;
      }, 0),
      count: fallback.length,
      statsReady: fallback.some((k) => (k.followers ?? 0) > 0),
      kols: fallback.map((k) => ({ ...k, posts7d: 0, lastPostedAt: null as Date | null }))
    };
  }
  return {
    weekKey: kols[0]?.weekKey || weekKey,
    updatedAt: kols.reduce((max, k) => {
      const t = k.lastFetchedAt?.getTime() ?? 0;
      return t > max ? t : max;
    }, 0),
    count: kols.length,
    statsReady: kols.some((k) => (k.followers ?? 0) > 0),
    kols: kols.map((k) => ({
      ...k,
      posts7d: k.posts.length,
      lastPostedAt: k.posts[0]?.postedAt ?? null
    }))
  };
}
