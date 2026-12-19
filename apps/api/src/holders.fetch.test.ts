import { afterEach, describe, expect, it, vi } from "vitest";
import { clearHoldersCache, explorerHoldersUrl, fetchTopHolders } from "./holders";

describe("fetchTopHolders solana", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    clearHoldersCache();
    delete process.env.HELIUS_API_KEY;
  });

  it("uses GoPlus holders when available (no RPC key needed)", async () => {
    const mint = "GoPlusMint11111111111111111111111111111111";
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("gopluslabs.io") && url.includes("solana")) {
        return {
          ok: true,
          json: async () => ({
            code: 1,
            result: {
              [mint]: {
                holder_count: 12840,
                holders: [
                  { account: "OwnerA", balance: "70", percent: "0.70", token_account: "AtaA" },
                  { account: "OwnerB", balance: "30", percent: "0.30", token_account: "AtaB" }
                ]
              }
            }
          })
        };
      }
      return { ok: false, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchTopHolders("solana", mint);
    expect(result.source).toBe("goplus");
    expect(result.pctBasis).toBe("supply");
    expect(result.holders).toHaveLength(2);
    expect(result.holders[0].address).toBe("OwnerA");
    expect(result.holders[0].pct).toBeCloseTo(70);
    expect(result.holders[0].tags).toContain("Whale");
    expect(result.totalHolders).toBe(12840);
  });

  it("tags KOL, smart money, and bundle wallets from tracked labels", async () => {
    const mint = "LabelMint11111111111111111111111111111111";
    const previousKey = process.env.CABALSPY_API_KEY;
    process.env.CABALSPY_API_KEY = "test-key";
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("gopluslabs.io") && url.includes("solana")) {
        return {
          ok: true,
          json: async () => ({
            code: 1,
            result: {
              [mint]: {
                holders: [
                  { account: "WhaleOwner", balance: "80", percent: "0.80", token_account: "WhaleAta" },
                  { account: "KolOwner", balance: "5", percent: "0.05", token_account: "KolAta" }
                ]
              }
            }
          })
        };
      }
      if (url.includes("/v1/tokens/holders") && url.includes("type=kol")) {
        return {
          ok: true,
          json: async () => ({
            data: {
              holders: [
                { profile: { wallet_address: "KolOwner" }, holdings: { still_holding: true, supply_pct: 5, token_amount: 5 } },
                { profile: { wallet_address: "OutsideKol" }, holdings: { still_holding: true, supply_pct: 0.2, token_amount: 2 } }
              ]
            }
          })
        };
      }
      if (url.includes("/v1/tokens/holders") && url.includes("type=smart")) {
        return {
          ok: true,
          json: async () => ({
            data: {
              holders: [
                { profile: { wallet_address: "WhaleOwner" }, holdings: { still_holding: true, supply_pct: 80, token_amount: 80 } }
              ]
            }
          })
        };
      }
      if (url.includes("/v1/bundle")) {
        return {
          ok: true,
          json: async () => ({
            data: { bundles: [{ bundle_wallets: [{ address: "KolOwner" }, { address: "SideWallet" }] }] }
          })
        };
      }
      return { ok: false, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      const result = await fetchTopHolders("solana", mint);
      expect(result.holders.find((holder) => holder.address === "KolOwner")?.tags).toEqual(expect.arrayContaining(["KOL", "Bundle"]));
      expect(result.holders.find((holder) => holder.address === "WhaleOwner")?.tags).toEqual(expect.arrayContaining(["Smart money", "Whale"]));
      expect(result.holders.find((holder) => holder.address === "OutsideKol")?.tags).toContain("KOL");
    } finally {
      if (previousKey === undefined) delete process.env.CABALSPY_API_KEY;
      else process.env.CABALSPY_API_KEY = previousKey;
    }
  });

  it("tags a Solana pool from Rugcheck known accounts", async () => {
    const mint = "PoolMint111111111111111111111111111111111";
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("gopluslabs.io") && url.includes("solana")) {
        return {
          ok: true,
          json: async () => ({
            code: 1,
            result: {
              [mint]: {
                holders: [
                  { account: "PoolOwner", balance: "40", percent: "0.40", token_account: "PoolVault" },
                  { account: "WhaleOwner", balance: "20", percent: "0.20", token_account: "WhaleAta" }
                ]
              }
            }
          })
        };
      }
      if (url.includes("rugcheck.xyz")) {
        return {
          ok: true,
          json: async () => ({
            knownAccounts: { PoolOwner: { name: "Pump Fun", type: "AMM" } },
            topHolders: [],
            markets: []
          })
        };
      }
      return { ok: false, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchTopHolders("solana", mint);
    expect(result.holders[0].tags).toEqual(["Pool"]);
    expect(result.holders[1].tags).toContain("Whale");
  });

  it("falls back to rugcheck when GoPlus is empty", async () => {
    const mint = "RugcheckMint11111111111111111111111111111";
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("gopluslabs.io")) {
        return { ok: true, json: async () => ({ code: 1, result: {} }) };
      }
      if (url.includes("rugcheck.xyz")) {
        return {
          ok: true,
          json: async () => ({
            topHolders: [
              {
                address: "Ata1",
                owner: "Wallet1",
                amount: 100,
                uiAmount: 100,
                pct: 55
              },
              {
                address: "Ata2",
                owner: "Wallet2",
                amount: 80,
                uiAmount: 80,
                pct: 45
              }
            ]
          })
        };
      }
      return { ok: false, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchTopHolders("solana", mint);
    expect(result.source).toBe("rugcheck");
    expect(result.holders[0].address).toBe("Wallet1");
    expect(result.holders[0].pct).toBeCloseTo(55);
  });

  it("falls back to RPC when aggregators fail", async () => {
    const mint = "RpcMint1111111111111111111111111111111111";
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: { body?: string }) => {
      const url = String(input);
      if (url.includes("gopluslabs.io") || url.includes("rugcheck.xyz")) {
        return { ok: false, status: 500, json: async () => ({}) };
      }
      const body = init?.body ? JSON.parse(String(init.body)) as { method?: string } : {};
      if (body.method === "getTokenLargestAccounts") {
        return {
          ok: true,
          json: async () => ({
            result: {
              value: [
                { address: "Aa111111111111111111111111111111111111111", amount: "700", uiAmount: 700, decimals: 0 },
                { address: "Bb222222222222222222222222222222222222222", amount: "300", uiAmount: 300, decimals: 0 }
              ]
            }
          })
        };
      }
      if (body.method === "getMultipleAccounts") {
        return { ok: true, json: async () => ({ result: { value: [null, null] } }) };
      }
      return { ok: false, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchTopHolders("solana", mint);
    expect(result.source).toBe("solana-rpc");
    expect(result.holders).toHaveLength(2);
    expect(result.holders[0].pct).toBeCloseTo(70);
  });

  it("recomputes GoPlus percents when provider returns 0", async () => {
    const mint = "So11111111111111111111111111111111111111112";
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("gopluslabs.io")) {
        return {
          ok: true,
          json: async () => ({
            result: {
              [mint]: {
                holders: [
                  { account: "Aa111111111111111111111111111111111111111", balance: "75", percent: "0" },
                  { account: "Bb222222222222222222222222222222222222222", balance: "25", percent: "0" }
                ]
              }
            }
          })
        };
      }
      return { ok: false, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const result = await fetchTopHolders("solana", mint);
    expect(result.source).toBe("goplus");
    expect(result.pctBasis).toBe("top_n");
    expect(result.holders[0].pct).toBeCloseTo(75);
    expect(result.holders[1].pct).toBeCloseTo(25);
  });
});

describe("fetchTopHolders evm", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    clearHoldersCache();
    delete process.env.ETHERSCAN_API_KEY;
    delete process.env.ETHPLORER_API_KEY;
  });

  it("uses GoPlus for Base without explorer API keys", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("gopluslabs.io") && url.includes("/8453")) {
        return {
          ok: true,
          json: async () => ({
            result: {
              "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913": {
                total_supply: "1000",
                holders: [
                  { address: "0xaaa1111111111111111111111111111111111111", balance: "800", percent: "0.8" },
                  { address: "0xbbb2222222222222222222222222222222222222", balance: "200", percent: "0.2" }
                ]
              }
            }
          })
        };
      }
      return { ok: false, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchTopHolders("base", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913");
    expect(result.source).toBe("goplus");
    expect(result.pctBasis).toBe("supply");
    expect(result.holders[0].pct).toBeCloseTo(80);
    expect(result.explorerUrl).toContain("basescan.org");
  });

  it("falls back to Blockscout when GoPlus is empty", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("gopluslabs.io")) {
        return { ok: true, json: async () => ({ result: {} }) };
      }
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
    expect(result.holders).toHaveLength(2);
  });
});

describe("explorerHoldersUrl", () => {
  it("builds chain explorer holder deep links", () => {
    expect(explorerHoldersUrl("solana", "Mint1")).toContain("solscan.io/token/Mint1");
    expect(explorerHoldersUrl("base", "0xabc")).toContain("basescan.org/token/0xabc");
    expect(explorerHoldersUrl("unknown", "0xabc")).toBeNull();
  });
});
