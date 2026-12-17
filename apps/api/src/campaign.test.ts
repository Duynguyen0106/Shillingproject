import { describe, expect, it } from "vitest";
import { campaignPercent } from "./campaign";

describe("campaignPercent", () => {
  it("returns 0 when there are no members", () => {
    expect(campaignPercent(5, 0)).toBe(0);
  });

  it("caps at 100%", () => {
    expect(campaignPercent(12, 10)).toBe(100);
  });

  it("rounds to one decimal", () => {
    expect(campaignPercent(1, 3)).toBe(33.3);
    expect(campaignPercent(2, 3)).toBe(66.7);
  });

  it("hits 100% when every member clicked", () => {
    expect(campaignPercent(8, 8)).toBe(100);
  });
});
