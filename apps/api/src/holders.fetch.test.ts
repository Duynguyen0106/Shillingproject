import { afterEach, describe, expect, it, vi } from "vitest";
import { explorerHoldersUrl, fetchTopHolders } from "./holders";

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
    expect(result.pctBasis).toBe("top_n");
    expect(result.explorerUrl).toContain("solscan.io/token/");
    expect(result.holders).toHaveLength(2);
    expect(result.holders[0].rank).toBe(1);
    expect(result.holders[0].pct).toBeCloseTo(70);
    expect(result.holders[1].pct).toBeCloseTo(30);
  });

  it("resolves token-account owners when getMultipleAccounts returns owners", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: { body?: string }) => {
      const body = JSON.parse(String(init?.body || "{}")) as { method?: string };
      if (body.method === "getTokenLargestAccounts") {
        return {
          ok: true,
          json: async () => ({
            result: {
              value: [
                { address: "TokenAcct11111111111111111111111111111111", amount: "100", uiAmount: 100, decimals: 0 }
              ]
            }
          })
        };
      }
      return {
        ok: true,
        json: async () => ({
          result: {
            value: [
              {
                data: { parsed: { info: { owner: "WalletOwner11111111111111111111111111111" } } }
              }
            ]
          }
        })
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    const result = await fetchTopHolders("solana", "Mint1111111111111111111111111111111111111");
    expect(result.holders[0].address).toBe("WalletOwner11111111111111111111111111111");
    expect(result.holders[0].ownerAddress).toBe("WalletOwner11111111111111111111111111111");
  });
});

describe("fetchTopHolders evm", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.ETHERSCAN_API_KEY;
    delete process.env.ETHPLORER_API_KEY;
  });

  it("uses Blockscout holders when available", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/v2/tokens/") && url.endsWith("/holders")) {
        return {
          ok: true,
          json: async () => ({
            items: [
              { address: { hash: "0xaaa1111111111111111111111111111111111111" }, value: "800" },
              { address: { hash: "0xbbb2222222222222222222222222222222222222" }, value: "200" }
            ]
          })
        };
      }
      if (url.includes("/api/v2/tokens/")) {
        return {
          ok: true,
          json: async () => ({ decimals: "0", total_supply: "1000" })
        };
      }
      return { ok: false, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchTopHolders("ethereum", "0xdac17f958d2ee523a2206206994597c13d831ec7");
    expect(result.source).toBe("blockscout");
    expect(result.pctBasis).toBe("supply");
    expect(result.holders).toHaveLength(2);
    expect(result.holders[0].pct).toBeCloseTo(80);
    expect(result.explorerUrl).toContain("etherscan.io/token/");
  });

  it("prefers Etherscan V2 when key is set", async () => {
    process.env.ETHERSCAN_API_KEY = "test-key";
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("action=tokenholderlist")) {
        return {
          ok: true,
          json: async () => ({
            status: "1",
            result: [
              { TokenHolderAddress: "0xAAA1111111111111111111111111111111111111", TokenHolderQuantity: "75" },
              { TokenHolderAddress: "0xBBB2222222222222222222222222222222222222", TokenHolderQuantity: "25" }
            ]
          })
        };
      }
      if (url.includes("action=tokeninfo")) {
        return {
          ok: true,
          json: async () => ({ status: "1", result: [{ TokenDecimal: "0" }] })
        };
      }
      return { ok: false, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchTopHolders("base", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913");
    expect(result.source).toBe("etherscan");
    expect(result.holders[0].uiAmount).toBe(75);
    expect(result.holders[0].pct).toBeCloseTo(75);
    expect(result.explorerUrl).toContain("basescan.org");
  });

  it("falls back to Ethplorer on ethereum when Blockscout fails", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("ethplorer.io")) {
        return {
          ok: true,
          json: async () => ({
            holders: [
              { address: "0xccc1111111111111111111111111111111111111", balance: 90, share: 90 },
              { address: "0xddd2222222222222222222222222222222222222", balance: 10, share: 10 }
            ]
          })
        };
      }
      return { ok: false, status: 403, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchTopHolders("ethereum", "0xdac17f958d2ee523a2206206994597c13d831ec7");
    expect(result.source).toBe("ethplorer");
    expect(result.pctBasis).toBe("supply");
    expect(result.holders[0].pct).toBe(90);
  });
});

describe("explorerHoldersUrl", () => {
  it("builds chain explorer holder deep links", () => {
    expect(explorerHoldersUrl("solana", "Mint1")).toContain("solscan.io/token/Mint1");
    expect(explorerHoldersUrl("base", "0xabc")).toContain("basescan.org/token/0xabc");
    expect(explorerHoldersUrl("unknown", "0xabc")).toBeNull();
  });
});
