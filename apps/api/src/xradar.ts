import { createHmac, timingSafeEqual } from "crypto";
import { FeedPostKind, PrismaClient } from "@prisma/client";
import { ingestNormalizedPost } from "./feed";
import { mentionMatches, parseXHandle, type NormalizedPost } from "./xfeed";

export type RadarIngestResult = {
  ok: true;
  event: string;
  deliveryId?: string;
  handle?: string;
  url?: string;
  communities: Array<{ communityId: string; created: boolean; postId: string; kind: string }>;
  skipped?: string;
};

type TwittrTweet = {
  id?: string;
  url?: string;
  text?: string;
  createdAt?: string;
  author?: {
    id?: string;
    username?: string;
    name?: string;
    followers?: number;
    followersCount?: number;
  };
  counts?: {
    likes?: number;
    retweets?: number;
    replies?: number;
    quotes?: number;
    views?: number;
  };
  replyTo?: unknown;
  retweetOf?: unknown;
  inReplyToId?: string | null;
};

type WeirXPost = {
  id?: string;
  url?: string;
  text?: string;
  createdAt?: string;
  inReplyToId?: string | null;
  likeCount?: number | null;
  retweetCount?: number | null;
  replyCount?: number | null;
  quoteCount?: number | null;
  viewCount?: number | null;
  author?: {
    id?: string;
    username?: string;
    name?: string;
    followersCount?: number;
  };
};

function safeEqualHexOrUtf8(expected: string, provided: string): boolean {
  try {
    const a = Buffer.from(expected);
    const b = Buffer.from(provided);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/** TwittrAPI: X-TwittrAPI-Signature = t=<unix>,v1=<hex HMAC of "<t>.<raw body>"> */
export function verifyTwittrApiSignature(
  header: string | undefined,
  rawBody: Buffer,
  secret: string,
  toleranceSec = 300
): boolean {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(
    header
      .split(",")
      .map((p) => p.trim().split("=", 2) as [string, string])
      .filter((pair) => pair[0] && pair[1])
  );
  const t = parts.t;
  const sig = parts.v1;
  if (!t || !/^\d+$/.test(t) || !sig) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > toleranceSec) return false;
  const expected = createHmac("sha256", secret)
    .update(`${t}.`)
    .update(rawBody)
    .digest("hex");
  return safeEqualHexOrUtf8(expected, sig);
}

/** Weir: HMAC-SHA256(secret, "{timestamp}.{eventId}.{rawBody}") as hex */
export function verifyWeirSignature(
  signature: string | undefined,
  timestamp: string | undefined,
  eventId: string | undefined,
  rawBody: Buffer,
  secret: string,
  toleranceSec = 300
): boolean {
  if (!signature || !timestamp || !eventId || !secret) return false;
  if (!/^\d+$/.test(timestamp)) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > toleranceSec) return false;
  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.${eventId}.`)
    .update(rawBody)
    .digest("hex");
  return safeEqualHexOrUtf8(expected, signature);
}

/** Generic radar: hex HMAC-SHA256 of raw body, or Twittr-style t=,v1= */
export function verifyRadarHmac(
  header: string | undefined,
  rawBody: Buffer,
  secret: string,
  toleranceSec = 300
): boolean {
  if (!header || !secret) return false;
  if (header.includes("v1=") && header.includes("t=")) {
    return verifyTwittrApiSignature(header, rawBody, secret, toleranceSec);
  }
  const hex = header.replace(/^sha256=/i, "").trim();
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  return safeEqualHexOrUtf8(expected, hex);
}

export function normalizeTwittrTweet(tweet: TwittrTweet, fallbackUserId?: string): NormalizedPost | null {
  const id = String(tweet.id || "").trim();
  const username = parseXHandle(tweet.author?.username || "") || null;
  if (!id || !/^\d+$/.test(id)) return null;
  const handle = username || "i";
  const url = tweet.url?.trim() || `https://x.com/${handle}/status/${id}`;
  const text = String(tweet.text || "").trim();
  if (!text) return null;
  const postedAt = tweet.createdAt ? new Date(tweet.createdAt) : new Date();
  return {
    id,
    url,
    authorHandle: handle,
    authorName: tweet.author?.name,
    authorId: tweet.author?.id || fallbackUserId,
    authorFollowers: tweet.author?.followers ?? tweet.author?.followersCount,
    text,
    postedAt: Number.isNaN(postedAt.getTime()) ? new Date() : postedAt,
    likeCount: tweet.counts?.likes,
    replyCount: tweet.counts?.replies,
    retweetCount: tweet.counts?.retweets,
    quoteCount: tweet.counts?.quotes,
    viewCount: tweet.counts?.views
  };
}

export function normalizeWeirXPost(post: WeirXPost): NormalizedPost | null {
  const id = String(post.id || "").trim();
  const username = parseXHandle(post.author?.username || "") || null;
  if (!id || !/^\d+$/.test(id)) return null;
  const handle = username || parseXHandle(post.url || "") || "i";
  const url = post.url?.trim() || `https://x.com/${handle}/status/${id}`;
  const text = String(post.text || "").trim();
  if (!text) return null;
  const postedAt = post.createdAt ? new Date(post.createdAt) : new Date();
  return {
    id,
    url,
    authorHandle: handle,
    authorName: post.author?.name,
    authorId: post.author?.id,
    authorFollowers: post.author?.followersCount,
    text,
    postedAt: Number.isNaN(postedAt.getTime()) ? new Date() : postedAt,
    likeCount: post.likeCount ?? undefined,
    replyCount: post.replyCount ?? undefined,
    retweetCount: post.retweetCount ?? undefined,
    quoteCount: post.quoteCount ?? undefined,
    viewCount: post.viewCount ?? undefined
  };
}

export type RadarCandidate = {
  post: NormalizedPost;
  isReply: boolean;
  isRetweet: boolean;
  monitoredUserId?: string;
};

function normalizeFlatRadarPost(nested: Record<string, unknown>, monitoredUserId?: string): RadarCandidate | null {
  const url = String(nested.url || nested.link || "").trim();
  const text = String(nested.text || nested.content || nested.title || "").trim();
  const handle =
    parseXHandle(String(nested.authorHandle || nested.username || "")) ||
    (typeof nested.author === "string" ? parseXHandle(nested.author) : null) ||
    (nested.author && typeof nested.author === "object"
      ? parseXHandle(String((nested.author as { username?: string }).username || ""))
      : null) ||
    parseXHandle(url) ||
    null;
  const idMatch = url.match(/status\/(\d+)/);
  const id = String(nested.id || nested.tweetId || idMatch?.[1] || "").trim();
  if (!url || !text || !handle || !id || !/^\d+$/.test(id)) return null;
  const postedAt = nested.postedAt || nested.createdAt || nested.publishedAt
    ? new Date(String(nested.postedAt || nested.createdAt || nested.publishedAt))
    : new Date();
  const authorObj = nested.author && typeof nested.author === "object" ? (nested.author as Record<string, unknown>) : null;
  return {
    post: {
      id,
      url: url.startsWith("http") ? url : `https://x.com/${handle}/status/${id}`,
      authorHandle: handle,
      authorName: nested.authorName
        ? String(nested.authorName)
        : authorObj?.name
          ? String(authorObj.name)
          : undefined,
      authorId: nested.authorId
        ? String(nested.authorId)
        : authorObj?.id
          ? String(authorObj.id)
          : monitoredUserId,
      authorFollowers:
        typeof nested.authorFollowers === "number"
          ? nested.authorFollowers
          : typeof authorObj?.followersCount === "number"
            ? authorObj.followersCount
            : undefined,
      text,
      postedAt: Number.isNaN(postedAt.getTime()) ? new Date() : postedAt,
      likeCount: typeof nested.likeCount === "number" ? nested.likeCount : undefined,
      replyCount: typeof nested.replyCount === "number" ? nested.replyCount : undefined,
      retweetCount: typeof nested.retweetCount === "number" ? nested.retweetCount : undefined,
      quoteCount: typeof nested.quoteCount === "number" ? nested.quoteCount : undefined,
      viewCount: typeof nested.viewCount === "number" ? nested.viewCount : undefined
    },
    isReply: Boolean(nested.replyTo || nested.isReply || nested.inReplyToId),
    isRetweet: Boolean(nested.retweetOf || nested.isRetweet),
    monitoredUserId
  };
}

/** Extract one or more posts from TwittrAPI, Weir, or a flat radar payload. */
export function extractRadarCandidates(body: unknown): {
  event: string;
  deliveryId?: string;
  candidates: RadarCandidate[];
  isTest: boolean;
} {
  const data = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const event = String(data.event || data.type || "tweet");
  const deliveryId = data.id ? String(data.id) : data.deliveryId ? String(data.deliveryId) : undefined;
  const isTest = event === "test" || event === "webhook.test";

  // TwittrAPI: { event: "tweet", tweet: {...} }
  if (data.tweet && typeof data.tweet === "object") {
    const tweet = data.tweet as TwittrTweet;
    const post = normalizeTwittrTweet(tweet, data.monitoredUserId ? String(data.monitoredUserId) : undefined);
    return {
      event,
      deliveryId,
      isTest,
      candidates: post
        ? [
            {
              post,
              isReply: Boolean(tweet.replyTo || tweet.inReplyToId),
              isRetweet: Boolean(tweet.retweetOf),
              monitoredUserId: data.monitoredUserId ? String(data.monitoredUserId) : undefined
            }
          ]
        : []
    };
  }

  // Weir: { type: "monitor.result.created", data: { results: [...] } }
  const weirData = data.data && typeof data.data === "object" ? (data.data as Record<string, unknown>) : null;
  if (weirData && Array.isArray(weirData.results)) {
    const candidates: RadarCandidate[] = [];
    for (const item of weirData.results) {
      if (!item || typeof item !== "object") continue;
      const raw = item as Record<string, unknown>;
      // Skip Reddit (author is a string; X embeds author object with username)
      if (typeof raw.author === "string" || raw.subreddit || raw.permalink) continue;
      const weirPost = normalizeWeirXPost(raw as WeirXPost);
      if (weirPost) {
        candidates.push({
          post: weirPost,
          isReply: Boolean(raw.inReplyToId),
          isRetweet: Boolean(raw.retweetedPost || raw.retweetOf || raw.isRetweet)
        });
        continue;
      }
      const flat = normalizeFlatRadarPost(raw);
      if (flat) candidates.push(flat);
    }
    return { event, deliveryId, isTest, candidates };
  }

  // Flat / nested single post
  const nested = (data.post && typeof data.post === "object" ? data.post : data) as Record<string, unknown>;
  const flat = normalizeFlatRadarPost(nested, data.monitoredUserId ? String(data.monitoredUserId) : undefined);
  return { event, deliveryId, isTest, candidates: flat ? [flat] : [] };
}

export async function ingestRadarPost(
  prisma: PrismaClient,
  post: NormalizedPost,
  options: {
    communityId?: string;
    skipReplies?: boolean;
    skipRetweets?: boolean;
    isReply?: boolean;
    isRetweet?: boolean;
    monitoredUserId?: string;
  } = {}
): Promise<RadarIngestResult> {
  if (options.skipReplies !== false && options.isReply) {
    return { ok: true, event: "tweet", handle: post.authorHandle, url: post.url, communities: [], skipped: "reply" };
  }
  if (options.skipRetweets !== false && options.isRetweet) {
    return { ok: true, event: "tweet", handle: post.authorHandle, url: post.url, communities: [], skipped: "retweet" };
  }

  const handle = post.authorHandle.toLowerCase();
  const watches = await prisma.kolWatch.findMany({
    where: {
      ...(options.communityId ? { communityId: options.communityId } : {}),
      OR: [
        { handle },
        ...(post.authorId || options.monitoredUserId
          ? [{ xUserId: post.authorId || options.monitoredUserId }]
          : [])
      ]
    },
    include: { community: { select: { id: true, ticker: true, contractAddress: true } } }
  });

  // Manual target: communityId without a matching KOL watch still ingests
  if (watches.length === 0 && options.communityId) {
    const community = await prisma.community.findUnique({
      where: { id: options.communityId },
      select: { id: true, ticker: true, contractAddress: true }
    });
    if (!community) {
      return { ok: true, event: "tweet", handle, url: post.url, communities: [], skipped: "community_not_found" };
    }
    const kind = mentionMatches(post.text, community.ticker, community.contractAddress)
      ? FeedPostKind.MENTION
      : FeedPostKind.KOL_POST;
    const result = await ingestNormalizedPost(prisma, community, post, kind);
    return {
      ok: true,
      event: "tweet",
      handle,
      url: post.url,
      communities: [{ communityId: community.id, created: result.created, postId: result.post.id, kind }]
    };
  }

  // Prefer curated GlobalKol handles when no community KolWatch matched
  if (watches.length === 0) {
    const globalKol = await prisma.globalKol?.findFirst?.({
      where: {
        active: true,
        OR: [
          { handle },
          ...(post.authorId || options.monitoredUserId
            ? [{ xUserId: post.authorId || options.monitoredUserId }]
            : [])
        ]
      }
    });
    if (!globalKol) {
      return { ok: true, event: "tweet", handle, url: post.url, communities: [], skipped: "no_kol_watch" };
    }

    if (post.authorId && !globalKol.xUserId) {
      await prisma.globalKol.update({ where: { id: globalKol.id }, data: { xUserId: post.authorId } }).catch(() => undefined);
    }

    const existingGlobal = await prisma.globalKolPost?.findUnique?.({ where: { url: post.url } });
    if (!existingGlobal) {
      await prisma.globalKolPost?.create?.({
        data: {
          globalKolId: globalKol.id,
          xPostId: post.id,
          url: post.url,
          authorHandle: handle,
          authorName: post.authorName ?? null,
          authorFollowers: post.authorFollowers ?? 0,
          text: post.text.slice(0, 2000),
          likeCount: post.likeCount ?? 0,
          replyCount: post.replyCount ?? 0,
          retweetCount: post.retweetCount ?? 0,
          quoteCount: post.quoteCount ?? 0,
          viewCount: post.viewCount ?? 0,
          postedAt: post.postedAt
        }
      }).catch(() => undefined);
    }

    const targets = await prisma.community.findMany({
      select: { id: true, ticker: true, contractAddress: true }
    });
    const communities: RadarIngestResult["communities"] = [];
    for (const community of targets) {
      if (!mentionMatches(post.text, community.ticker, community.contractAddress)) continue;
      const result = await ingestNormalizedPost(prisma, community, post, FeedPostKind.MENTION);
      communities.push({
        communityId: community.id,
        created: result.created,
        postId: result.post.id,
        kind: FeedPostKind.MENTION
      });
    }
    return { ok: true, event: "tweet", handle, url: post.url, communities };
  }

  const communities: RadarIngestResult["communities"] = [];
  const seen = new Set<string>();
  for (const watch of watches) {
    if (seen.has(watch.communityId)) continue;
    seen.add(watch.communityId);
    if (post.authorId && !watch.xUserId) {
      await prisma.kolWatch.update({ where: { id: watch.id }, data: { xUserId: post.authorId } }).catch(() => undefined);
    }
    const kind = mentionMatches(post.text, watch.community.ticker, watch.community.contractAddress)
      ? FeedPostKind.MENTION
      : FeedPostKind.KOL_POST;
    const result = await ingestNormalizedPost(prisma, watch.community, post, kind, watch.id);
    communities.push({
      communityId: watch.communityId,
      created: result.created,
      postId: result.post.id,
      kind
    });
  }

  return { ok: true, event: "tweet", handle, url: post.url, communities };
}
