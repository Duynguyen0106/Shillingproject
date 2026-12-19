import { mentionMatches } from "./xfeed";

export type BuffPost = {
  id: string;
  url: string;
  authorHandle: string;
  authorName?: string | null;
  authorFollowers?: number | null;
  text: string;
  postedAt: Date | string;
  likeCount?: number | null;
  replyCount?: number | null;
  retweetCount?: number | null;
  quoteCount?: number | null;
  heat?: number;
  live?: boolean;
};

export type BuffAttention = {
  mentionCount: number;
  uniqueAuthors: number;
  kolMentionCount: number;
  kolAuthorCount: number;
  likes: number;
  replies: number;
  reposts: number;
  engagement: number;
  latestPostedAt: string | null;
};

function postedMs(value: Date | string): number {
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

function count(value: number | null | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;
}

function postScore(post: BuffPost): number {
  return count(post.likeCount) + count(post.replyCount) + count(post.retweetCount) + count(post.quoteCount);
}

/** Collapse x.com / twitter.com and trailing slashes so one status is one mention. */
export function canonicalPostUrl(url: string): string {
  return url
    .trim()
    .replace(/^https?:\/\/(www\.)?(twitter|x)\.com/i, "https://x.com")
    .replace(/[?#].*$/, "")
    .replace(/\/$/, "");
}

function mentionsMint(text: string, tickers: Array<string | null | undefined>, contractAddress?: string | null): boolean {
  const names = [...new Set(tickers.map((ticker) => ticker?.replace(/^\$/, "").trim()).filter((ticker): ticker is string => Boolean(ticker)))];
  if (names.some((ticker) => mentionMatches(text, ticker, null))) return true;
  return mentionMatches(text, null, contractAddress);
}

/** Keep posts that mention this mint, newest first, one row per status URL. */
export function matchingBuffPosts(
  posts: BuffPost[],
  ticker?: string | string[] | null,
  contractAddress?: string | null
): BuffPost[] {
  const tickers = Array.isArray(ticker) ? ticker : [ticker];
  const best = new Map<string, BuffPost>();
  for (const post of posts) {
    const url = canonicalPostUrl(post.url || "");
    if (!url) continue;
    if (!mentionsMint(post.text, tickers, contractAddress)) continue;
    const next = { ...post, url, authorHandle: post.authorHandle.toLowerCase() };
    const prev = best.get(url);
    if (!prev || postScore(next) > postScore(prev) || (postScore(next) === postScore(prev) && postedMs(next.postedAt) > postedMs(prev.postedAt))) {
      best.set(url, next);
    }
  }
  return [...best.values()].sort((a, b) => postedMs(b.postedAt) - postedMs(a.postedAt));
}

export function summarizeBuffAttention(posts: BuffPost[], kolHandles: Iterable<string>): {
  attention: BuffAttention;
  kolPosts: BuffPost[];
} {
  const kolSet = new Set([...kolHandles].map((handle) => handle.toLowerCase()));
  const authors = new Set<string>();
  const kolAuthors = new Set<string>();
  const kolPosts: BuffPost[] = [];
  let likes = 0;
  let replies = 0;
  let reposts = 0;
  let latest = 0;

  for (const post of posts) {
    const handle = post.authorHandle.toLowerCase();
    authors.add(handle);
    likes += count(post.likeCount);
    replies += count(post.replyCount);
    reposts += count(post.retweetCount) + count(post.quoteCount);
    latest = Math.max(latest, postedMs(post.postedAt));
    if (kolSet.has(handle)) {
      kolAuthors.add(handle);
      kolPosts.push(post);
    }
  }

  return {
    attention: {
      mentionCount: posts.length,
      uniqueAuthors: authors.size,
      kolMentionCount: kolPosts.length,
      kolAuthorCount: kolAuthors.size,
      likes,
      replies,
      reposts,
      engagement: likes + replies + reposts,
      latestPostedAt: latest > 0 ? new Date(latest).toISOString() : null
    },
    kolPosts
  };
}
