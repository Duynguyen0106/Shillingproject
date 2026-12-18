import { describe, expect, it } from "vitest";
import { attentionScoreFromSignals, isoWeekKey, weeklyRankNeedsRefresh } from "./kolWeek";
import { filterKolDirectory } from "./kolDirectoryFilters";
import { loadTopCryptoKolSeed, normalizeKolKind } from "./globalKolFeed";

describe("isoWeekKey", () => {
  it("formats an ISO week key", () => {
    // 2026-12-17 is a Thursday in ISO week 51
    expect(isoWeekKey(new Date("2026-12-17T12:00:00Z"))).toBe("2026-W51");
  });
});

describe("attentionScoreFromSignals", () => {
  it("weights engagement and followers", () => {
    const score = attentionScoreFromSignals({
      followers: 100_000,
      likeCount: 10,
      replyCount: 2,
      retweetCount: 1,
      quoteCount: 1,
      viewCount: 1_000,
      postCount: 2
    });
    // 1000 followers term + 10 + 4 + 3 + 3 + 10 views + 50 posts = 1080
    expect(score).toBe(1080);
  });

  it("re-runs a ranked week when scores or followers never landed", () => {
    expect(
      weeklyRankNeedsRefresh({
        weekKey: "2026-W51",
        currentWeek: "2026-W51",
        scores: [0, 0, 0],
        followers: [null, null, null]
      })
    ).toBe(true);
    expect(
      weeklyRankNeedsRefresh({
        weekKey: "2026-W51",
        currentWeek: "2026-W51",
        scores: [1200, 800],
        followers: [50_000, 12_000]
      })
    ).toBe(false);
  });

  it("never goes negative", () => {
    expect(
      attentionScoreFromSignals({
        followers: 0,
        likeCount: 0,
        replyCount: 0,
        retweetCount: 0,
        quoteCount: 0,
        viewCount: 0,
        postCount: 0
      })
    ).toBe(0);
  });
});

describe("Top 100 seed kinds", () => {
  it("tags org accounts separately from people", () => {
    const seed = loadTopCryptoKolSeed();
    expect(seed.length).toBe(100);
    expect(seed.filter((row) => normalizeKolKind(row.kind) === "org").length).toBe(32);
    expect(seed.find((row) => row.handle === "Binance")?.kind).toBe("org");
    expect(seed.find((row) => row.handle === "blknoiz06")?.kind).toBe("person");
  });
});

describe("filterKolDirectory", () => {
  const rows = [
    {
      handle: "ansem",
      displayName: "Ansem",
      followers: 600_000,
      verified: true,
      kind: "person",
      attentionScore: 900,
      posts7d: 4
    },
    {
      handle: "binance",
      displayName: "Binance",
      followers: 10_000_000,
      verified: true,
      kind: "org",
      attentionScore: 2000,
      posts7d: 8
    },
    {
      handle: "small",
      displayName: "Small",
      followers: 2_000,
      verified: false,
      kind: "person",
      attentionScore: 10,
      posts7d: 0
    }
  ];

  it("filters by kind, followers, verified, and activity", () => {
    expect(filterKolDirectory(rows, { kind: "person" }).map((k) => k.handle)).toEqual(["ansem", "small"]);
    expect(filterKolDirectory(rows, { minFollowers: 50_000, statsReady: true }).map((k) => k.handle)).toEqual([
      "ansem",
      "binance"
    ]);
    expect(filterKolDirectory(rows, { verifiedOnly: true, activeThisWeek: true }).map((k) => k.handle)).toEqual([
      "ansem",
      "binance"
    ]);
  });

  it("does not apply verified or activity filters before quality stats exist", () => {
    expect(
      filterKolDirectory(
        rows.map((row) => ({ ...row, verified: false, posts7d: 0 })),
        { verifiedOnly: true, activeThisWeek: true, qualityReady: false }
      )
    ).toHaveLength(3);
  });

  it("does not apply follower floors before profile stats exist", () => {
    expect(
      filterKolDirectory(
        rows.map((row) => ({ ...row, followers: null })),
        { minFollowers: 100_000, statsReady: false }
      )
    ).toHaveLength(3);
  });
});
