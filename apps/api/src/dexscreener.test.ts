import { describe, expect, it, vi } from "vitest";
import {
  parseTokenQuery,
  sanitizeTokenQuery,
  pickCanonicalPair,
  normalizeContract,
  tokenTrustSignals,
  tokenProofFromOrders,
  fetchDexTopBoosts,
  fetchDexTrendingCatalog
} from "./dexscreener";

describe("DexScreener query parsing", () => {
  it("parses a DexScreener pair URL", () => {
    expect(parseTokenQuery("https://dexscreener.com/ethereum/0x11950d141ecb863f01007bb7db3b4e34ed3a8960")).toEqual({
      kind: "url",
      chainId: "ethereum",
      address: "0x11950d141ecb863f01007bb7db3b4e34ed3a8960"
    });
  });

  it("parses an EVM contract and a ticker search", () => {
    expect(parseTokenQuery("0x6982508145454ce325ddbe47a25d4ec3d2311933")).toEqual({
      kind: "address",
      address: "0x6982508145454ce325ddbe47a25d4ec3d2311933"
    });
    expect(parseTokenQuery("PEPE")).toEqual({ kind: "search", q: "PEPE" });
  });

  it("strips CA: / contract: paste labels and treats them as addresses", () => {
    expect(sanitizeTokenQuery("CA: 0x6982508145454ce325ddbe47a25d4ec3d2311933")).toBe(
      "0x6982508145454ce325ddbe47a25d4ec3d2311933"
    );
    expect(parseTokenQuery("CA:0x6982508145454ce325ddbe47a25d4ec3d2311933")).toEqual({
      kind: "address",
      address: "0x6982508145454ce325ddbe47a25d4ec3d2311933"
    });
    expect(parseTokenQuery("  0x6982508145454ce325ddbe47a25d4ec3d2311933  ")).toEqual({
      kind: "address",
      address: "0x6982508145454ce325ddbe47a25d4ec3d2311933"
    });
  });

  it("picks the highest-liquidity pair as the canonical token", () => {
    const token = pickCanonicalPair([
      {
        chainId: "ethereum",
        url: "https://dexscreener.com/ethereum/low",
        baseToken: { address: "0xabc", name: "Pepe", symbol: "PEPE" },
        liquidity: { usd: 100 }
      },
      {
        chainId: "ethereum",
        url: "https://dexscreener.com/ethereum/high",
        pairAddress: "0xpair",
        baseToken: { address: "0x6982508145454ce325ddbe47a25d4ec3d2311933", name: "Pepe", symbol: "PEPE" },
        liquidity: { usd: 9_000_000 }
      }
    ], "0x6982508145454ce325ddbe47a25d4ec3d2311933");
    expect(token?.address).toBe(normalizeContract("0x6982508145454ce325ddbe47a25d4ec3d2311933"));
    expect(token?.liquidityUsd).toBe(9_000_000);
    expect(token?.matchedBy).toBe("address");
  });

  it("flags thin liquidity as high-risk", () => {
    const token = pickCanonicalPair([
      {
        chainId: "ethereum",
        pairAddress: "0xpair",
        baseToken: { address: "0xabcabcabcabcabcabcabcabcabcabcabcabcabca", name: "Scam", symbol: "SCAM" },
        liquidity: { usd: 800 }
      }
    ]);
    const trust = tokenTrustSignals(token!, false);
    expect(trust.level).toBe("high-risk");
    expect(trust.reasons.some((reason) => reason.includes("$10k"))).toBe(true);
  });

  it("keeps thin liquidity high-risk even with a paid DexScreener profile", () => {
    const token = pickCanonicalPair([
      {
        chainId: "ethereum",
        pairAddress: "0xpair",
        baseToken: { address: "0xabcabcabcabcabcabcabcabcabcabcabcabcabca", name: "Scam", symbol: "SCAM" },
        liquidity: { usd: 800 }
      }
    ]);
    const proof = tokenProofFromOrders([
      { type: "tokenProfile", status: "approved" },
      { type: "communityTakeover", status: "approved" }
    ]);
    const trust = tokenTrustSignals(token!, false, proof);
    expect(proof.paidProfile).toBe(true);
    expect(proof.communityTakeover).toBe(true);
    expect(trust.level).toBe("high-risk");
    expect(trust.reasons.some((reason) => reason.includes("community takeover"))).toBe(true);
  });

  it("ignores unpaid DexScreener orders", () => {
    const proof = tokenProofFromOrders([{ type: "tokenProfile", status: "pending" }]);
    expect(proof.paidProfile).toBe(false);
    expect(proof.orders).toHaveLength(0);
  });

  it("parses DexScreener top boosts and dedupes by mint", async () => {
    const fetcher = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        {
          url: "https://dexscreener.com/solana/a",
          chainId: "solana",
          tokenAddress: "TokenA1111111111111111111111111111111111111",
          totalAmount: 100,
          openGraph: "https://cdn.example/a.png"
        },
        {
          url: "https://dexscreener.com/solana/a2",
          chainId: "solana",
          tokenAddress: "TokenA1111111111111111111111111111111111111",
          totalAmount: 50
        }
      ]
    });
    const boosts = await fetchDexTopBoosts(fetcher as never);
    expect(boosts).toHaveLength(1);
    expect(boosts[0].totalAmount).toBe(100);
    expect(boosts[0].openGraph).toContain("cdn.example");
  });

  it("merges top/latest boosts and profiles across chains", async () => {
    const fetcher = vi.fn(async (url: string) => {
      const path = String(url);
      if (path.includes("token-boosts/top")) {
        return {
          ok: true,
          json: async () => [
            {
              chainId: "solana",
              tokenAddress: "SolMint111111111111111111111111111111111111",
              totalAmount: 200
            }
          ]
        };
      }
      if (path.includes("token-boosts/latest")) {
        return {
          ok: true,
          json: async () => [
            {
              chainId: "bsc",
              tokenAddress: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
              totalAmount: 80
            }
          ]
        };
      }
      if (path.includes("token-profiles/latest")) {
        return {
          ok: true,
          json: async () => [
            {
              chainId: "ethereum",
              tokenAddress: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
              icon: "https://cdn.example/eth.png"
            },
            {
              // Same mint as top boost — keep higher boost, adopt icon
              chainId: "solana",
              tokenAddress: "SolMint111111111111111111111111111111111111",
              icon: "https://cdn.example/sol.png"
            }
          ]
        };
      }
      if (path.includes("token-profiles/recent-updates")) {
        return {
          ok: true,
          json: async () => [
            {
              chainId: "base",
              tokenAddress: "0xcccccccccccccccccccccccccccccccccccccccc"
            }
          ]
        };
      }
      return { ok: false, json: async () => ([]) };
    });

    const catalog = await fetchDexTrendingCatalog(fetcher as never);
    expect(catalog.map((c) => c.chainId).sort()).toEqual(["base", "bsc", "ethereum", "solana"]);
    expect(catalog[0].chainId).toBe("solana");
    expect(catalog[0].totalAmount).toBe(200);
    expect(catalog[0].icon).toContain("cdn.example/sol");
  });
});
