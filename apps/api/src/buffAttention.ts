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

/** Keep posts that mention this mint, newest first, one row per URL. */
export function matchingBuffPosts(
  posts: BuffPost[],
  ticker?: string | null,
  contractAddress?: string | null
): BuffPost[] {
  const seen = new Set<string>();
  const matched: BuffPost[] = [];
  for (const post of posts) {
    const url = post.url?.trim();
    if (!url || seen.has(url)) continue;
    if (!mentionMatches(post.text, ticker, contractAddress)) continue;
    seen.add(url);
    matched.push({ ...post, authorHandle: post.authorHandle.toLowerCase() });
  }
  matched.sort((a, b) => postedMs(b.postedAt) - postedMs(a.postedAt));
  return matched;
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
