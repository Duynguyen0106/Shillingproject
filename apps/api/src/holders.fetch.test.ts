import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchTopHolders } from "./holders";

describe("fetchTopHolders solana", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.HELIUS_API_KEY;
  });

  it("maps getTokenLargestAccounts into ranked holders", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          result: {
            value: [
              { address: "Aa111111111111111111111111111111111111111", amount: "700", uiAmount: 700, decimals: 0 },
              { address: "Bb222222222222222222222222222222222222222", amount: "300", uiAmount: 300, decimals: 0 }
            ]
          }
        })
      })
    );
    const result = await fetchTopHolders("solana", "Mint1111111111111111111111111111111111111");
    expect(result.source).toBe("solana-rpc");
    expect(result.holders).toHaveLength(2);
    expect(result.holders[0].rank).toBe(1);
    expect(result.holders[0].pct).toBeCloseTo(70);
    expect(result.holders[1].pct).toBeCloseTo(30);
  });
});
