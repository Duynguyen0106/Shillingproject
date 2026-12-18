import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "./app";
import {
  clearDexTrendCache,
  getTrendingCommunities,
  isEligible,
  normalizeLog,
  parseTrendChain,
  parseTrendWindow,
  rankDexBoosts,
  rankTrending,
  scoreCommunity,
  velocityRatio,
  windowMs,
  type CommunityTrendInput
} from "./communityTrend";

function baseInput(overrides: Partial<CommunityTrendInput> = {}): CommunityTrendInput {
  return {
    id: "c1",
    name: "Pepe Community",
    ticker: "PEPE",
    description: "A raid community",
    chainId: "ethereum",
    contractAddress: "0x6982508145454ce325ddbe47a25d4ec3d2311933",
    imageUrl: null,
    xCommunityUrl: null,
    memberCount: 12,
    joins: 3,
    activity: 5,
    mentions: 2,
    priorJoins: 1,
    priorActivity: 2,
    priorMentions: 1,
    ...overrides
  };
}

describe("communityTrend parsers", () => {
  it("picks volume and % change for the selected window", async () => {
    const { volumeForWindow, priceChangeForWindow } = await import("./communityTrend");
    const volumes = { h1: 10, h6: 60, h24: 240 };
    expect(volumeForWindow(volumes, "1h")).toBe(10);
    expect(volumeForWindow(volumes, "6h")).toBe(60);
    expect(volumeForWindow(volumes, "24h")).toBe(240);
    expect(volumeForWindow({ h24: 100 }, "1h")).toBe(100);
    expect(priceChangeForWindow({ h1: 1, h6: 6, h24: 24 }, "6h")).toBe(6);
    expect(priceChangeForWindow({ h24: 9 }, "1h")).toBe(9);
  });

  it("defaults window to 6h and accepts 1h/24h", () => {
    expect(parseTrendWindow(undefined)).toBe("6h");
    expect(parseTrendWindow("1h")).toBe("1h");
    expect(parseTrendWindow("24H")).toBe("24h");
    expect(parseTrendWindow("nope")).toBe("6h");
    expect(windowMs("1h")).toBe(3_600_000);
    expect(windowMs("6h")).toBe(21_600_000);
    expect(windowMs("24h")).toBe(86_400_000);
  });

  it("parses chain filters", () => {
    expect(parseTrendChain(undefined)).toBe("all");
    expect(parseTrendChain("ALL")).toBe("all");
    expect(parseTrendChain("Solana")).toBe("solana");
  });
});

describe("communityTrend eligibility", () => {
  it("requires bound CA + chain, ticker, profile, and window signal", () => {
    expect(isEligible(baseInput())).toBe(true);
    expect(isEligible(baseInput({ contractAddress: null }))).toBe(false);
    expect(isEligible(baseInput({ chainId: "" }))).toBe(false);
    expect(isEligible(baseInput({ ticker: " " }))).toBe(false);
    expect(
      isEligible(baseInput({ description: null, imageUrl: null, xCommunityUrl: null }))
    ).toBe(false);
    expect(isEligible(baseInput({ joins: 0, activity: 0, mentions: 0 }))).toBe(false);
  });

  it("allows thin membership only with enough activity", () => {
    expect(isEligible(baseInput({ memberCount: 1, activity: 2 }))).toBe(false);
    expect(isEligible(baseInput({ memberCount: 1, activity: 3 }))).toBe(true);
    expect(isEligible(baseInput({ memberCount: 2, activity: 1 }))).toBe(true);
  });
});

describe("communityTrend scoring", () => {
  it("normalizes with soft log and velocity", () => {
    expect(normalizeLog(0, 10)).toBe(0);
    expect(normalizeLog(9, 9)).toBe(1);
    expect(velocityRatio(0, 0)).toBe(0);
    expect(velocityRatio(5, 0)).toBe(1);
    expect(velocityRatio(6, 2)).toBe(1); // capped at 3x → 1.0
  });

  it("ranks by trendScore with mention/join tie-breaks and omits ineligible", () => {
    const hot = baseInput({
      id: "hot",
      ticker: "HOT",
      joins: 10,
      activity: 20,
      mentions: 15,
      priorJoins: 2,
      priorActivity: 4,
      priorMentions: 1
    });
    const rising = baseInput({
      id: "rise",
      ticker: "RISE",
      joins: 4,
      activity: 6,
      mentions: 8,
      priorJoins: 0,
      priorActivity: 1,
      priorMentions: 0
    });
    const spam = baseInput({
      id: "spam",
      ticker: "SPAM",
      contractAddress: null,
      joins: 99,
      activity: 99,
      mentions: 99
    });

    const rows = rankTrending([spam, rising, hot], 10);
    expect(rows.map((r) => r.communityId)).toEqual(["hot", "rise"]);
    expect(rows[0].rank).toBe(1);
    expect(rows[0].trendScore).toBeGreaterThan(rows[1].trendScore);
    expect(rows[0].href).toContain("/c/ethereum/");
    expect(rows[0].joinsDelta).toBe(10);
    expect(rows[0].mentionCount).toBe(15);
  });

  it("computes a 0–100 score from weighted components", () => {
    const { trendScore, velocity } = scoreCommunity(baseInput({ joins: 10, activity: 10, mentions: 10 }), {
      joins: 10,
      activity: 10,
      mentions: 10
    });
    expect(trendScore).toBeGreaterThan(50);
    expect(trendScore).toBeLessThanOrEqual(100);
    expect(velocity).toBeGreaterThan(0);
  });
});

describe("GET /communities/trending", () => {
  it("returns ranked eligible rows for a chain/window", async () => {
    const communities = [
      {
        id: "c-hot",
        name: "Hot Coin",
        ticker: "HOT",
        description: "Live",
        chainId: "solana",
        contractAddress: "So11111111111111111111111111111111111111112",
        imageUrl: "https://example.com/hot.png",
        xCommunityUrl: null,
        focusAt: new Date(),
        _count: { members: 8 }
      },
      {
        id: "c-cold",
        name: "Cold",
        ticker: "COLD",
        description: null,
        chainId: "solana",
        contractAddress: null,
        imageUrl: null,
        xCommunityUrl: null,
        focusAt: null,
        _count: { members: 1 }
      }
    ];

    const prisma = {
      community: {
        findMany: vi.fn().mockResolvedValue(communities)
      },
      communityMember: {
        groupBy: vi
          .fn()
          .mockResolvedValueOnce([{ communityId: "c-hot", _count: { id: 4 } }])
          .mockResolvedValueOnce([{ communityId: "c-hot", _count: { id: 1 } }])
      },
      feedShill: {
        groupBy: vi
          .fn()
          .mockResolvedValueOnce([{ communityId: "c-hot", _count: { id: 6 } }])
          .mockResolvedValueOnce([{ communityId: "c-hot", _count: { id: 2 } }])
      },
      feedPost: {
        groupBy: vi
          .fn()
          .mockResolvedValueOnce([{ communityId: "c-hot", _count: { id: 3 } }])
          .mockResolvedValueOnce([])
      },
      missionClaim: {
        findMany: vi.fn().mockResolvedValue([])
      },
      submission: {
        findMany: vi.fn().mockResolvedValue([])
      }
    };

    const app = createApp(prisma as never);
    const res = await request(app).get(
      "/communities/trending?chain=solana&window=6h&limit=10&source=community"
    );

    expect(res.status).toBe(200);
    expect(res.body.window).toBe("6h");
    expect(res.body.chain).toBe("solana");
    expect(res.body.source).toBe("community");
    expect(res.body.rows).toHaveLength(1);
    expect(res.body.rows[0].communityId).toBe("c-hot");
    expect(res.body.rows[0].joinsDelta).toBe(4);
    expect(res.body.rows[0].activityCount).toBeGreaterThanOrEqual(7); // shills + focus
    expect(res.body.rows[0].mentionCount).toBe(3);
    expect(res.body.rows[0].trendScore).toBeGreaterThan(0);
    expect(res.body.activeChains).toContain("solana");
  });

  it("ranks DexScreener rows by window volume then boost", () => {
    const candidates = [
      {
        boost: {
          url: "https://dexscreener.com/solana/a",
          chainId: "solana",
          tokenAddress: "TokenA1111111111111111111111111111111111111",
          amount: 10,
          totalAmount: 50,
          icon: null,
          header: null,
          openGraph: null,
          description: null
        },
        name: "Alpha",
        ticker: "AAA",
        imageUrl: null,
        communityId: null,
        memberCount: 0,
        volume1hUsd: 9_000,
        volume6hUsd: 40_000,
        volume24hUsd: 50_000,
        priceChange1h: 12,
        priceChange6h: 20,
        priceChange24h: 5
      },
      {
        boost: {
          url: "https://dexscreener.com/solana/b",
          chainId: "solana",
          tokenAddress: "TokenB1111111111111111111111111111111111111",
          amount: 100,
          totalAmount: 500,
          icon: null,
          header: null,
          openGraph: null,
          description: null
        },
        name: "Beta",
        ticker: "BBB",
        imageUrl: null,
        communityId: "c-bound",
        memberCount: 3,
        volume1hUsd: 1_000,
        volume6hUsd: 8_000,
        volume24hUsd: 200_000,
        priceChange1h: 1,
        priceChange6h: 2,
        priceChange24h: 40
      }
    ];
    const by1h = rankDexBoosts(candidates, 10, "1h");
    expect(by1h[0].ticker).toBe("AAA");
    expect(by1h[0].volume24hUsd).toBe(9_000);
    expect(by1h[0].priceChange24h).toBe(12);

    const by24h = rankDexBoosts(candidates, 10, "24h");
    expect(by24h[0].ticker).toBe("BBB");
    expect(by24h[0].volume24hUsd).toBe(200_000);
    expect(by24h[0].priceChange24h).toBe(40);
    expect(by24h[0].boostAmount).toBe(500);
    expect(by24h[0].communityId).toBe("c-bound");
  });

  it("carries Dex market stats onto boost trend rows", () => {
    const rows = rankDexBoosts(
      [
        {
          boost: {
            url: "https://dexscreener.com/solana/a",
            chainId: "solana",
            tokenAddress: "TokenA1111111111111111111111111111111111111",
            amount: 10,
            totalAmount: 50,
            icon: null,
            header: null,
            openGraph: null,
            description: null
          },
          name: "Alpha",
          ticker: "AAA",
          imageUrl: null,
          communityId: null,
          memberCount: 0,
          marketCapUsd: 1_100_000,
          volume24hUsd: 50_000,
          liquidityUsd: 816_000,
          priceChange24h: 42.5,
          pairCreatedAt: Date.now() - 23 * 60 * 60_000
        }
      ],
      5,
      "24h"
    );
    expect(rows[0].marketCapUsd).toBe(1_100_000);
    expect(rows[0].volume24hUsd).toBe(50_000);
    expect(rows[0].liquidityUsd).toBe(816_000);
    expect(rows[0].priceChange24h).toBe(42.5);
    expect(rows[0].pairCreatedAt).toBeGreaterThan(0);
  });

  it("normalizes chain aliases like sol → solana", async () => {
    const { parseTrendChain, normalizeTrendChainId } = await import("./communityTrend");
    expect(normalizeTrendChainId("sol")).toBe("solana");
    expect(parseTrendChain("ETH")).toBe("ethereum");
  });
});

describe("Dex trending cache", () => {
  afterEach(() => {
    clearDexTrendCache();
    vi.unstubAllGlobals();
  });

  it("returns the last Dex list when a later catalog fetch is empty", async () => {
    const mint = "CacheMint111111111111111111111111111111111";
    let catalogCalls = 0;
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("token-boosts") || url.includes("token-profiles")) {
        catalogCalls += 1;
        if (catalogCalls > 4) {
          return { ok: true, json: async () => [] };
        }
        return {
          ok: true,
          json: async () => [
            {
              chainId: "solana",
              tokenAddress: mint,
              amount: 10,
              totalAmount: 10
            }
          ]
        };
      }
      if (url.includes("/latest/dex/tokens/")) {
        return {
          ok: true,
          json: async () => ({
            pairs: [
              {
                chainId: "solana",
                pairAddress: "Pair111",
                baseToken: { address: mint, name: "Cache", symbol: "CACHE" },
                priceUsd: "1",
                liquidity: { usd: 100000 },
                volume: { h6: 50000, h24: 80000, h1: 1000 },
                priceChange: { h6: 2, h24: 3, h1: 1 }
              }
            ]
          })
        };
      }
      return { ok: false, json: async () => ({}) };
    });

    const prisma = {
      community: { findMany: vi.fn().mockResolvedValue([]) },
      communityMember: { groupBy: vi.fn().mockResolvedValue([]) },
      feedShill: { groupBy: vi.fn().mockResolvedValue([]) },
      feedPost: { groupBy: vi.fn().mockResolvedValue([]) },
      missionClaim: { findMany: vi.fn().mockResolvedValue([]) },
      submission: { findMany: vi.fn().mockResolvedValue([]) }
    };

    const first = await getTrendingCommunities(prisma as never, {
      window: "6h",
      chain: "all",
      limit: 10,
      source: "dexscreener",
      fetcher: fetcher as never
    });
    expect(first.source).toBe("dexscreener");
    expect(first.rows.length).toBeGreaterThan(0);

    const second = await getTrendingCommunities(prisma as never, {
      window: "6h",
      chain: "all",
      limit: 10,
      source: "dexscreener",
      fetcher: fetcher as never
    });
    expect(second.source).toBe("dexscreener");
    expect(second.rows[0]?.contractAddress).toBe(mint);
  });
});
