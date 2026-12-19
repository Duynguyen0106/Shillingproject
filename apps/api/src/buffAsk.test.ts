import { describe, expect, it } from "vitest";
import { answerBuffQuestion, buildBuffBrief } from "../../web/lib/buffAsk";

const facts = {
  ticker: "BONK",
  priceUsd: "0.000002",
  priceChange5m: -0.1,
  priceChange1h: 2.86,
  priceChange6h: 2.4,
  priceChange24h: -4.45,
  liquidityUsd: 214000,
  volume1hUsd: 1840,
  volume24hUsd: 338000,
  buys1h: 10,
  sells1h: 13,
  buys24h: 6400,
  sells24h: 7100,
  top10Pct: 41,
  topHolderPct: 10.9,
  topHolderLabel: "51yZy0",
  auditRisks: ["Metadata mutable"],
  auditAvailable: true,
  mentionCount: 3,
  kolMentionCount: 2,
  mentionSearch: "failed"
};

describe("buff ask", () => {
  it("builds a factual rebound brief and suggested questions", () => {
    const brief = buildBuffBrief(facts);
    expect(brief.headline).toBe("Short rebound inside a 24h decline");
    expect(brief.summary).toContain("+2.86%");
    expect(brief.summary).toContain("sells lead buys");
    expect(brief.questions).toHaveLength(3);
  });

  it("answers holder and audit questions from the loaded facts", () => {
    expect(answerBuffQuestion("How concentrated are the top holders?", facts)).toContain("41.0%");
    expect(answerBuffQuestion("What did the coin audit find?", facts)).toContain("Metadata mutable");
    expect(answerBuffQuestion("Who posted on X?", facts)).toContain("3 stored X mention");
  });
});
