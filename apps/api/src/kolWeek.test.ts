import { describe, expect, it } from "vitest";
import { attentionScoreFromSignals, isoWeekKey } from "./kolWeek";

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
