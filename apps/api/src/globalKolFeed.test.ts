import { describe, expect, it, vi, beforeEach } from "vitest";
import { FeedPostKind } from "@prisma/client";

const fetchHandleTweets = vi.fn();
const fetchUserProfile = vi.fn();
const mentionMatches = vi.fn((text: string, ticker?: string | null, ca?: string | null) => {
  if (ticker && new RegExp(`\\$${ticker}\\b`, "i").test(text)) return true;
  if (ca && text.toLowerCase().includes(ca.toLowerCase())) return true;
  return false;
});

vi.mock("./xfeed", () => ({
  configuredFeedProvider: () => "twitterapi.io",
  fetchHandleTweets: (...args: unknown[]) => fetchHandleTweets(...args),
  fetchUserProfile: (...args: unknown[]) => fetchUserProfile(...args),
  mentionMatches: (...args: unknown[]) => mentionMatches(...(args as [string, string | null, string | null])),
  parseXHandle: (raw: string) => raw.replace(/^@/, "").toLowerCase()
}));

vi.mock("./livefeed", () => ({
  publishLivePost: vi.fn(),
  toLiveFeedEvent: vi.fn((communityId: string, post: { id: string }) => ({ type: "post", communityId, post }))
}));

import { pollGlobalKols, mergeGlobalMentionsForCommunity } from "./globalKolFeed";

beforeEach(() => {
  fetchHandleTweets.mockReset();
  fetchUserProfile.mockReset();
  mentionMatches.mockClear();
});

describe("pollGlobalKols", () => {

  it("fans mentioning tweets into matching communities only", async () => {
    fetchUserProfile.mockResolvedValue({
      handle: "vitalikbuterin",
      displayName: "Vitalik",
      followers: 5_000_000,
      verified: true
    });
    fetchHandleTweets.mockResolvedValue([
      {
        id: "t1",
        url: "https://x.com/vitalikbuterin/status/1",
        authorHandle: "vitalikbuterin",
        text: "Huge move on $DEMO today",
        postedAt: new Date("2026-01-01T00:00:00Z"),
        authorFollowers: 100000,
        likeCount: 10,
        replyCount: 0,
        retweetCount: 0,
        quoteCount: 0,
        viewCount: 0
      },
      {
        id: "t2",
        url: "https://x.com/vitalikbuterin/status/2",
        authorHandle: "vitalikbuterin",
        text: "gm market",
        postedAt: new Date("2026-01-01T01:00:00Z"),
        authorFollowers: 100000,
        likeCount: 1,
        replyCount: 0,
        retweetCount: 0,
        quoteCount: 0,
        viewCount: 0
      }
    ]);

    const ingested: Array<{ communityId: string; url: string; kind: FeedPostKind }> = [];
    const prisma = {
      globalKol: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "gk1",
            handle: "vitalikbuterin",
            displayName: null,
            lastFetchedAt: null,
            followers: null,
            xUserId: null,
            bio: null,
            profileImageUrl: null,
            following: null,
            statusesCount: null,
            verified: false,
            active: true
          }
        ]),
        update: vi.fn()
      },
      globalKolPost: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: "gp", ...data })),
        update: vi.fn()
      },
      community: {
        findMany: vi.fn().mockResolvedValue([
          { id: "c-demo", ticker: "DEMO", chainId: "base", contractAddress: "0xdemo" },
          { id: "c-other", ticker: "OTHER", chainId: "base", contractAddress: "0xother" }
        ])
      },
      feedPost: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn(async ({ data }: { data: { communityId: string; url: string; kind: FeedPostKind } }) => {
          ingested.push({ communityId: data.communityId, url: data.url, kind: data.kind });
          return {
            id: `fp-${ingested.length}`,
            ...data,
            shillCount: 0,
            provedCount: 0,
            authorName: null
          };
        }),
        update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => data)
      },
      kolWatch: {
        upsert: vi.fn().mockResolvedValue({})
      }
    } as never;

    const onNewMention = vi.fn(async () => "mission-1");
    const result = await pollGlobalKols(prisma, { onNewMention });

    expect(result.polled).toBe(1);
    expect(result.newPosts).toBe(2);
    expect(result.fanned).toBe(1);
    expect(ingested).toEqual([
      {
        communityId: "c-demo",
        url: "https://x.com/vitalikbuterin/status/1",
        kind: FeedPostKind.MENTION
      }
    ]);
    expect(onNewMention).toHaveBeenCalledTimes(1);
    expect(onNewMention).toHaveBeenCalledWith(
      expect.objectContaining({
        communityId: "c-demo",
        ticker: "DEMO",
        post: expect.objectContaining({ url: "https://x.com/vitalikbuterin/status/1" })
      })
    );
  });
});

describe("mergeGlobalMentionsForCommunity", () => {
  it("ingests matching GlobalKolPost rows into one community without X calls", async () => {
    const community = {
      id: "c-demo",
      ticker: "DEMO",
      chainId: "base",
      contractAddress: "0xdemo"
    };
    const prisma = {
      community: {
        findUnique: vi.fn().mockResolvedValue(community)
      },
      globalKolPost: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "gp1",
            xPostId: "t1",
            url: "https://x.com/a/status/1",
            authorHandle: "a",
            text: "$DEMO moon",
            postedAt: new Date(),
            authorFollowers: 10,
            likeCount: 1,
            replyCount: 0,
            retweetCount: 0,
            quoteCount: 0,
            viewCount: 0,
            authorName: "A"
          },
          {
            id: "gp2",
            xPostId: "t2",
            url: "https://x.com/a/status/2",
            authorHandle: "a",
            text: "unrelated",
            postedAt: new Date(),
            authorFollowers: 10,
            likeCount: 0,
            replyCount: 0,
            retweetCount: 0,
            quoteCount: 0,
            viewCount: 0,
            authorName: "A"
          }
        ])
      },
      feedPost: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
          id: "fp1",
          ...data,
          shillCount: 0,
          provedCount: 0
        })),
        update: vi.fn()
      },
      kolWatch: {
        upsert: vi.fn().mockResolvedValue({})
      }
    } as never;

    const result = await mergeGlobalMentionsForCommunity(prisma, "c-demo");
    expect(result).toMatchObject({ added: 1, mentions: 1 });
    expect(fetchHandleTweets).not.toHaveBeenCalled();
  });
});
