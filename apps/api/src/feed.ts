import { FeedPostKind, PrismaClient } from "@prisma/client";
import { publishLivePost, toLiveFeedEvent } from "./livefeed";
import {
  parseXHandle,
  type NormalizedKol,
  type NormalizedPost
} from "./xfeed";

export type FeedHooks = {
  onNewMention: (input: {
    communityId: string;
    ticker: string;
    chainId: string | null;
    contractAddress: string | null;
    post: {
      id: string;
      url: string;
      authorHandle: string;
      text: string;
      postedAt: Date;
    };
  }) => Promise<string | null>;
};

function postMetrics(post: NormalizedPost) {
  return {
    authorName: post.authorName,
    authorFollowers: post.authorFollowers ?? 0,
    likeCount: post.likeCount ?? 0,
    replyCount: post.replyCount ?? 0,
    retweetCount: post.retweetCount ?? 0,
    quoteCount: post.quoteCount ?? 0,
    viewCount: post.viewCount ?? 0,
    text: post.text.slice(0, 2000),
    postedAt: post.postedAt
  };
}

function kolProfileData(profile: NormalizedKol) {
  return {
    displayName: profile.displayName,
    xUserId: profile.xUserId,
    bio: profile.bio,
    profileImageUrl: profile.profileImageUrl,
    followers: profile.followers,
    following: profile.following,
    statusesCount: profile.statusesCount,
    verified: profile.verified ?? false,
    lastFetchedAt: new Date()
  };
}

export async function ingestNormalizedPost(
  prisma: PrismaClient,
  community: { id: string; ticker: string; contractAddress: string | null },
  post: NormalizedPost,
  kind: FeedPostKind,
  kolWatchId?: string | null,
  sharedByWallet?: string | null
) {
  const existing = await prisma.feedPost.findUnique({
    where: { communityId_url: { communityId: community.id, url: post.url } }
  });
  if (existing) {
    const updated = await prisma.feedPost.update({
      where: { id: existing.id },
      data: {
        ...postMetrics(post),
        ...(sharedByWallet && !existing.sharedByWallet ? { sharedByWallet } : {})
      }
    });
    return { post: updated, created: false as const };
  }
  const created = await prisma.feedPost.create({
    data: {
      communityId: community.id,
      kolWatchId: kolWatchId || undefined,
      sharedByWallet: sharedByWallet || undefined,
      kind,
      url: post.url,
      authorHandle: post.authorHandle,
      ...postMetrics(post)
    }
  });
  await announceNewPost(prisma, community.id, created).catch(() => undefined);
  return { post: created, created: true as const };
}

async function announceNewPost(
  prisma: PrismaClient,
  communityId: string,
  post: {
    id: string;
    kind: string;
    url: string;
    authorHandle: string;
    authorName?: string | null;
    authorFollowers?: number | null;
    text: string;
    likeCount?: number | null;
    replyCount?: number | null;
    retweetCount?: number | null;
    quoteCount?: number | null;
    viewCount?: number | null;
    postedAt: Date;
    createdAt?: Date | null;
    missionId?: string | null;
    kolWatchId?: string | null;
  }
) {
  let kol = null;
  if (post.kolWatchId) {
    kol = await prisma.kolWatch?.findUnique?.({ where: { id: post.kolWatchId } }) ?? null;
  }
  if (!kol) {
    kol = await prisma.kolWatch?.findFirst?.({ where: { communityId, handle: post.authorHandle } }) ?? null;
  }
  if (!kol) {
    kol = await prisma.globalKol?.findFirst?.({
      where: { handle: post.authorHandle.toLowerCase(), active: true }
    }) ?? null;
  }
  publishLivePost(toLiveFeedEvent(communityId, post, kol));
}

/** @deprecated Prefer mergeGlobalMentionsForCommunity — kept for tests/compat. */
export async function refreshCommunityFeed(prisma: PrismaClient, communityId: string, hooks?: FeedHooks) {
  const { mergeGlobalMentionsForCommunity } = await import("./globalKolFeed");
  return mergeGlobalMentionsForCommunity(prisma, communityId, hooks);
}

/** @deprecated Prefer pollGlobalKols — kept for tests/compat. */
export async function refreshAllCommunityFeeds(prisma: PrismaClient, hooks?: FeedHooks) {
  const { pollGlobalKols } = await import("./globalKolFeed");
  return pollGlobalKols(prisma, hooks);
}

export function parseWatchHandle(input: string): string | null {
  return parseXHandle(input);
}

export { kolProfileData };
