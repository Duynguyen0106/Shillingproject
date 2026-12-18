import { readFileSync } from "fs";
import { join } from "path";
import { FeedPostKind, PrismaClient } from "@prisma/client";
import { ingestNormalizedPost, type FeedHooks } from "./feed";
import {
  configuredFeedProvider,
  fetchHandleTweets,
  fetchUserProfile,
  mentionMatches,
  type NormalizedPost
} from "./xfeed";

const PROFILE_REFRESH_MS = 6 * 60 * 60 * 1000; // 6h
export const GLOBAL_KOL_CAP = 100;

export type GlobalKolKind = "person" | "org";

type SeedKol = { handle: string; displayName?: string; kind?: string };

export function normalizeKolKind(raw?: string | null): GlobalKolKind {
  return raw === "org" ? "org" : "person";
}

export function loadTopCryptoKolSeed(): SeedKol[] {
  const candidates = [
    // Docker runner WORKDIR is /app/apps/api
    join(process.cwd(), "data/top-crypto-kols.json"),
    join(process.cwd(), "apps/api/data/top-crypto-kols.json"),
    // Compiled dist → ../data ; tsx src → ../data from src/
    join(__dirname, "../data/top-crypto-kols.json"),
    join(__dirname, "../../data/top-crypto-kols.json"),
    join(__dirname, "data/top-crypto-kols.json")
  ];
  for (const path of candidates) {
    try {
      const raw = JSON.parse(readFileSync(path, "utf8")) as SeedKol[];
      if (Array.isArray(raw) && raw.length) return raw;
    } catch {
      /* try next */
    }
  }
  // eslint-disable-next-line no-console
  console.warn("[globalKol] top-crypto-kols.json not found — Top 100 directory will be empty");
  return [];
}

export async function ensureGlobalKolsSeeded(prisma: PrismaClient) {
  const seed = loadTopCryptoKolSeed().slice(0, GLOBAL_KOL_CAP);
  for (const row of seed) {
    const handle = row.handle.trim().replace(/^@/, "").toLowerCase();
    if (!handle) continue;
    const kind = normalizeKolKind(row.kind);
    await prisma.globalKol.upsert({
      where: { handle },
      create: {
        handle,
        displayName: row.displayName || null,
        kind,
        active: true
      },
      update: {
        displayName: row.displayName || undefined,
        kind,
        active: true
      }
    });
  }
  return seed.length;
}

function toGlobalPostData(globalKolId: string, post: NormalizedPost) {
  return {
    globalKolId,
    xPostId: post.id,
    url: post.url,
    authorHandle: post.authorHandle.toLowerCase(),
    authorName: post.authorName ?? null,
    authorFollowers: post.authorFollowers ?? 0,
    text: post.text.slice(0, 2000),
    likeCount: post.likeCount ?? 0,
    replyCount: post.replyCount ?? 0,
    retweetCount: post.retweetCount ?? 0,
    quoteCount: post.quoteCount ?? 0,
    viewCount: post.viewCount ?? 0,
    postedAt: post.postedAt
  };
}

/**
 * Poll curated top GlobalKols once (not per-community).
 * New posts → GlobalKolPost; fan into community feeds only on ticker/CA mention.
 */
export async function pollGlobalKols(prisma: PrismaClient, hooks?: FeedHooks) {
  const provider = configuredFeedProvider();
  if (provider === "none") {
    return {
      provider,
      polled: 0,
      newPosts: 0,
      fanned: 0,
      message: "Set TWITTERAPI_IO_KEY or X_BEARER_TOKEN to poll top crypto KOLs."
    };
  }

  await ensureGlobalKolsSeeded(prisma).catch(() => 0);

  const ranked = await prisma.globalKol.findMany({
    where: { active: true, rank: { not: null } },
    orderBy: [{ rank: "asc" }, { handle: "asc" }],
    take: GLOBAL_KOL_CAP
  });
  const kols =
    ranked.length > 0
      ? ranked
      : await prisma.globalKol.findMany({
          where: { active: true },
          orderBy: [{ lastFetchedAt: "asc" }, { handle: "asc" }],
          take: GLOBAL_KOL_CAP
        });

  const communities = await prisma.community.findMany({
    select: { id: true, ticker: true, chainId: true, contractAddress: true }
  });

  let polled = 0;
  let newPosts = 0;
  let fanned = 0;

  for (const kol of kols) {
    polled += 1;
    const needsProfile =
      !kol.lastFetchedAt || Date.now() - kol.lastFetchedAt.getTime() > PROFILE_REFRESH_MS || !kol.followers;

    const [profile, tweets] = await Promise.all([
      needsProfile ? fetchUserProfile(kol.handle).catch(() => null) : Promise.resolve(null),
      fetchHandleTweets(kol.handle).catch(() => [] as NormalizedPost[])
    ]);

    if (profile) {
      await prisma.globalKol.update({
        where: { id: kol.id },
        data: {
          displayName: profile.displayName ?? kol.displayName,
          xUserId: profile.xUserId ?? kol.xUserId,
          bio: profile.bio ?? kol.bio,
          profileImageUrl: profile.profileImageUrl ?? kol.profileImageUrl,
          followers: profile.followers ?? kol.followers,
          following: profile.following ?? kol.following,
          statusesCount: profile.statusesCount ?? kol.statusesCount,
          verified: profile.verified ?? kol.verified,
          lastFetchedAt: new Date()
        }
      });
    } else {
      await prisma.globalKol.update({
        where: { id: kol.id },
        data: { lastFetchedAt: new Date() }
      });
    }

    for (const tweet of tweets) {
      const existing = await prisma.globalKolPost.findUnique({ where: { url: tweet.url } });
      if (existing) {
        await prisma.globalKolPost.update({
          where: { id: existing.id },
          data: {
            likeCount: tweet.likeCount ?? existing.likeCount,
            replyCount: tweet.replyCount ?? existing.replyCount,
            retweetCount: tweet.retweetCount ?? existing.retweetCount,
            quoteCount: tweet.quoteCount ?? existing.quoteCount,
            viewCount: tweet.viewCount ?? existing.viewCount,
            authorFollowers: tweet.authorFollowers ?? existing.authorFollowers,
            text: tweet.text.slice(0, 2000)
          }
        });
        continue;
      }

      await prisma.globalKolPost.create({ data: toGlobalPostData(kol.id, tweet) });
      newPosts += 1;

      for (const community of communities) {
        if (!mentionMatches(tweet.text, community.ticker, community.contractAddress)) continue;
        const result = await ingestNormalizedPost(prisma, community, tweet, FeedPostKind.MENTION);
        if (!result.created) continue;
        fanned += 1;
        const missionId = await hooks?.onNewMention({
          communityId: community.id,
          ticker: community.ticker,
          chainId: community.chainId,
          contractAddress: community.contractAddress,
          post: result.post
        });
        if (missionId) {
          await prisma.feedPost.update({
            where: { id: result.post.id },
            data: { missionId, notifiedAt: new Date() }
          });
        }
      }
    }
  }

  return { provider, polled, newPosts, fanned };
}

/** DB-only: merge recent GlobalKolPosts that mention this community into its feed. */
export async function mergeGlobalMentionsForCommunity(
  prisma: PrismaClient,
  communityId: string,
  hooks?: FeedHooks
) {
  const community = await prisma.community.findUnique({
    where: { id: communityId },
    select: { id: true, ticker: true, chainId: true, contractAddress: true }
  });
  if (!community) return { error: "Community not found" as const, added: 0 };

  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const globals = await prisma.globalKolPost.findMany({
    where: { postedAt: { gte: since } },
    orderBy: { postedAt: "desc" },
    take: 200
  });

  let added = 0;
  let mentions = 0;
  for (const gp of globals) {
    if (!mentionMatches(gp.text, community.ticker, community.contractAddress)) continue;
    const result = await ingestNormalizedPost(
      prisma,
      community,
      {
        id: gp.xPostId || gp.id,
        url: gp.url,
        authorHandle: gp.authorHandle,
        authorName: gp.authorName || undefined,
        authorFollowers: gp.authorFollowers,
        text: gp.text,
        postedAt: gp.postedAt,
        likeCount: gp.likeCount,
        replyCount: gp.replyCount,
        retweetCount: gp.retweetCount,
        quoteCount: gp.quoteCount,
        viewCount: gp.viewCount
      },
      FeedPostKind.MENTION
    );
    if (!result.created) continue;
    added += 1;
    mentions += 1;
    const missionId = await hooks?.onNewMention({
      communityId: community.id,
      ticker: community.ticker,
      chainId: community.chainId,
      contractAddress: community.contractAddress,
      post: result.post
    });
    if (missionId) {
      await prisma.feedPost.update({
        where: { id: result.post.id },
        data: { missionId, notifiedAt: new Date() }
      });
    }
  }

  return {
    provider: configuredFeedProvider(),
    added,
    mentions,
    message: "Merged matching top-KOL posts from the global poll (no per-community X pull)."
  };
}
