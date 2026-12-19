import { applyWalletLabels, clearHolderLabelCache } from "./holderLabels";

export type HolderTag = "Pool" | "Whale" | "Creator" | "Insider" | "Locker" | "Burned" | "Contract" | "KOL" | "Smart money" | "Bundle";

export type TokenHolder = {
  address: string;
  /** Wallet owner when resolved; otherwise the token-account / holder address. */
  ownerAddress?: string | null;
  /** Token account when the provider returns one. Used to match pool vaults. */
  tokenAccount?: string | null;
  amount: number;
  uiAmount: number | null;
  pct: number | null;
  rank: number;
  tags?: HolderTag[];
};

export type HoldersResult = {
  chainId: string;
  address: string;
  holders: TokenHolder[];
  source:
    | "solana-rpc"
    | "helius"
    | "etherscan"
    | "blockscout"
    | "ethplorer"
    | "goplus"
    | "rugcheck"
    | "none";
  totalSupply?: number | null;
  /** Total holder count reported by the holder source, when available. */
  totalHolders?: number | null;
  /** How `pct` was computed. */
  pctBasis?: "supply" | "top_n";
  explorerUrl?: string | null;
  message?: string;
};

const EVM_CHAINS = new Set([
  "ethereum",
  "eth",
  "base",
  "bsc",
  "arbitrum",
  "polygon",
  "avalanche",
  "optimism"
]);

type EvmChainMeta = {
  chainId: number;
  explorerHolders: (token: string) => string;
  blockscout?: string;
};

const EVM_META: Record<string, EvmChainMeta> = {
  ethereum: {
    chainId: 1,
    explorerHolders: (t) => `https://etherscan.io/token/${t}#balances`,
    blockscout: "https://eth.blockscout.com"
  },
  eth: {
    chainId: 1,
    explorerHolders: (t) => `https://etherscan.io/token/${t}#balances`,
    blockscout: "https://eth.blockscout.com"
  },
  base: {
    chainId: 8453,
    explorerHolders: (t) => `https://basescan.org/token/${t}#balances`,
    blockscout: "https://base.blockscout.com"
  },
  bsc: {
    chainId: 56,
    explorerHolders: (t) => `https://bscscan.com/token/${t}#balances`
  },
  arbitrum: {
    chainId: 42161,
    explorerHolders: (t) => `https://arbiscan.io/token/${t}#balances`,
    blockscout: "https://arbitrum.blockscout.com"
  },
  polygon: {
    chainId: 137,
    explorerHolders: (t) => `https://polygonscan.com/token/${t}#balances`,
    blockscout: "https://polygon.blockscout.com"
  },
  avalanche: {
    chainId: 43114,
    explorerHolders: (t) => `https://snowtrace.io/token/${t}#balances`
  },
  optimism: {
    chainId: 10,
    explorerHolders: (t) => `https://optimistic.etherscan.io/token/${t}#balances`,
    blockscout: "https://optimism.blockscout.com"
  }
};

const CACHE_TTL_MS = 5 * 60_000;
const CACHE_STALE_MS = 30 * 60_000;
const holdersCache = new Map<string, { at: number; value: HoldersResult }>();

function cacheGet(key: string, allowStale = false): HoldersResult | null {
  const hit = holdersCache.get(key);
  if (!hit) return null;
  const age = Date.now() - hit.at;
  if (age > CACHE_STALE_MS) {
    holdersCache.delete(key);
    return null;
  }
  if (!allowStale && age > CACHE_TTL_MS) return null;
  return hit.value;
}

function cacheSet(key: string, value: HoldersResult) {
  if (!value.holders.length) return;
  holdersCache.set(key, { at: Date.now(), value });
}

/** Test helper — clears the in-memory holders cache. */
export function clearHoldersCache() {
  holdersCache.clear();
  clearHolderLabelCache();
}

function solanaRpcCandidates(): Array<{ url: string; source: "helius" | "solana-rpc" }> {
  const out: Array<{ url: string; source: "helius" | "solana-rpc" }> = [];
  if (process.env.HELIUS_API_KEY) {
    out.push({
      url: `https://mainnet.helius-rpc.com/?api-key=${process.env.HELIUS_API_KEY}`,
      source: "helius"
    });
  }
  if (process.env.SOLANA_RPC_URL) {
    out.push({ url: process.env.SOLANA_RPC_URL, source: "solana-rpc" });
  }
  if (process.env.ALCHEMY_API_KEY) {
    out.push({
      url: `https://solana-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`,
      source: "solana-rpc"
    });
  }
  out.push({ url: "https://api.mainnet-beta.solana.com", source: "solana-rpc" });
  return out;
}

function solanaExplorerHolders(mint: string): string {
  return `https://solscan.io/token/${mint}#holders`;
}

async function resolveSolanaOwners(
  rpcUrl: string,
  tokenAccounts: string[]
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (tokenAccounts.length === 0) return out;
  const res = await fetch(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getMultipleAccounts",
      params: [tokenAccounts, { encoding: "jsonParsed" }]
    }),
    signal: AbortSignal.timeout(12_000)
  });
  if (!res.ok) return out;
  const body = (await res.json()) as {
    result?: {
      value?: Array<{
        data?: { parsed?: { info?: { owner?: string } } };
      } | null>;
    };
  };
  const values = body.result?.value ?? [];
  values.forEach((account, index) => {
    const owner = account?.data?.parsed?.info?.owner;
    const tokenAccount = tokenAccounts[index];
    if (owner && tokenAccount) out.set(tokenAccount, owner);
  });
  return out;
}

/** Free GoPlus Solana security payload includes top holders (wallet owners). */
async function fetchGoPlusSolanaHolders(mint: string): Promise<HoldersResult | null> {
  const url = `https://api.gopluslabs.io/api/v1/solana/token_security?contract_addresses=${encodeURIComponent(mint)}`;
  const res = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(12_000)
  });
  if (!res.ok) return null;
  const body = (await res.json()) as {
    code?: number;
    result?: Record<
      string,
      {
        holder_count?: number | string;
        holders?: Array<{
          account?: string;
          balance?: string;
          percent?: string;
          tag?: string;
          token_account?: string;
        }>;
      }
    >;
  };
  const row = body.result?.[mint] || body.result?.[Object.keys(body.result || {})[0] || ""];
  const rows = row?.holders ?? [];
  if (!rows.length) return null;

  const holders = rows.slice(0, 20).map((item, index) => {
    const uiAmount = Number(item.balance || 0);
    const pctFrac = Number(item.percent || 0);
    return {
      address: String(item.account || item.token_account || "").trim(),
      ownerAddress: item.account || null,
      tokenAccount: item.token_account || null,
      amount: uiAmount,
      uiAmount: Number.isFinite(uiAmount) ? uiAmount : null,
      pct: Number.isFinite(pctFrac) && pctFrac > 0 ? pctFrac * 100 : null,
      rank: index + 1
    };
  }).filter((h) => h.address);

  if (!holders.length) return null;
  const filled = fillMissingHolderPct(holders);
  return {
    chainId: "solana",
    address: mint,
    holders: filled.holders,
    source: "goplus",
    pctBasis: filled.recomputed ? "top_n" : "supply",
    totalHolders: holderCount(row?.holder_count),
    explorerUrl: solanaExplorerHolders(mint),
    message: filled.recomputed
      ? "Share % is of the listed holders (provider supply % was missing)."
      : undefined
  };
}

function holderCount(value: unknown): number | null {
  const count = Number(value);
  return Number.isFinite(count) && count > 0 ? Math.round(count) : null;
}

function fillMissingHolderPct(holders: TokenHolder[]): { holders: TokenHolder[]; recomputed: boolean } {
  const missing = holders.length > 0 && holders.every((h) => h.pct == null || h.pct === 0);
  if (!missing) return { holders, recomputed: false };
  const total = holders.reduce((sum, h) => sum + (h.uiAmount ?? h.amount ?? 0), 0);
  if (!(total > 0)) return { holders, recomputed: false };
  return {
    recomputed: true,
    holders: holders.map((h) => ({
      ...h,
      pct: ((h.uiAmount ?? h.amount ?? 0) / total) * 100
    }))
  };
}

/** Rugcheck report includes topHolders with owner wallets (fallback when GoPlus is empty). */
async function fetchRugcheckSolanaHolders(mint: string): Promise<HoldersResult | null> {
  const res = await fetch(`https://api.rugcheck.xyz/v1/tokens/${encodeURIComponent(mint)}/report`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(15_000)
  });
  if (!res.ok) return null;
  const body = (await res.json()) as {
    totalHolders?: number | string;
    topHolders?: Array<{
      address?: string;
      owner?: string;
      amount?: number;
      uiAmount?: number;
      pct?: number;
      insider?: boolean;
    }>;
  };
  const rows = body.topHolders ?? [];
  if (!rows.length) return null;

  const holders = rows.slice(0, 20).map((item, index) => {
    const owner = item.owner || null;
    const amount = Number(item.amount || 0);
    const uiAmount = item.uiAmount != null ? Number(item.uiAmount) : null;
    return {
      address: String(owner || item.address || ""),
      ownerAddress: owner,
      tokenAccount: item.address || null,
      amount,
      uiAmount: Number.isFinite(uiAmount as number) ? uiAmount : null,
      pct: typeof item.pct === "number" ? item.pct : null,
      rank: index + 1
    };
  }).filter((h) => h.address);

  if (!holders.length) return null;
  return {
    chainId: "solana",
    address: mint,
    holders,
    source: "rugcheck",
    pctBasis: "supply",
    totalHolders: holderCount(body.totalHolders),
    explorerUrl: solanaExplorerHolders(mint)
  };
}

async function fetchSolanaRpcHolders(mint: string): Promise<HoldersResult> {
  const explorerUrl = solanaExplorerHolders(mint);
  let lastMessage = "Solana RPC unavailable";

  for (const candidate of solanaRpcCandidates()) {
    try {
      const res = await fetch(candidate.url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getTokenLargestAccounts",
          params: [mint]
        }),
        signal: AbortSignal.timeout(12_000)
      });
      if (!res.ok) {
        lastMessage = `RPC ${res.status}`;
        continue;
      }
      const body = (await res.json()) as {
        result?: { value?: Array<{ address: string; amount: string; uiAmount: number | null; decimals: number }> };
        error?: { message?: string };
      };
      if (body.error) {
        lastMessage = body.error.message || "RPC error";
        continue;
      }
      const rows = body.result?.value ?? [];
      if (!rows.length) {
        lastMessage = "No large token accounts returned";
        continue;
      }
      const total = rows.reduce((sum, row) => sum + Number(row.amount || 0), 0);
      const owners = await resolveSolanaOwners(
        candidate.url,
        rows.map((row) => row.address)
      ).catch(() => new Map<string, string>());

      const holders = rows.slice(0, 20).map((row, index) => {
        const amount = Number(row.amount || 0);
        const owner = owners.get(row.address) ?? null;
        return {
          address: owner || row.address,
          ownerAddress: owner,
          amount,
          uiAmount: row.uiAmount,
          pct: total > 0 ? (amount / total) * 100 : null,
          rank: index + 1
        };
      });

      return {
        chainId: "solana",
        address: mint,
        holders,
        source: candidate.source,
        totalSupply: total || null,
        pctBasis: "top_n",
        explorerUrl,
        message: "Share % is of the top token accounts returned by RPC (not full circulating supply)."
      };
    } catch (err) {
      lastMessage = err instanceof Error ? err.message : "RPC failed";
    }
  }

  return {
    chainId: "solana",
    address: mint,
    holders: [],
    source: "none",
    explorerUrl,
    message: friendlyHolderError(lastMessage)
  };
}

function friendlyHolderError(raw: string | undefined): string {
  const text = (raw || "").trim();
  if (!text) return "Holder list unavailable right now. Open Explorer or retry.";
  if (/429|rate.?limit/i.test(text)) {
    return "Holder list is rate-limited right now. Retry in a moment, or open Explorer.";
  }
  if (/rpc/i.test(text)) {
    return "Holder list unavailable right now. Retry, or open Explorer.";
  }
  return text;
}

async function fetchSolanaHolders(mint: string): Promise<HoldersResult> {
  const goplus = await fetchGoPlusSolanaHolders(mint).catch(() => null);
  if (goplus?.holders.length) return goplus;

  // A single miss should not swap the hub onto a fallback with a different holder count.
  const retry = await fetchGoPlusSolanaHolders(mint).catch(() => null);
  if (retry?.holders.length) return retry;

  const rugcheck = await fetchRugcheckSolanaHolders(mint).catch(() => null);
  if (rugcheck?.holders.length) return rugcheck;

  return fetchSolanaRpcHolders(mint);
}

async function fetchGoPlusEvmHolders(chainKey: string, tokenAddress: string): Promise<HoldersResult | null> {
  const meta = EVM_META[chainKey];
  if (!meta) return null;
  const url = `https://api.gopluslabs.io/api/v1/token_security/${meta.chainId}?contract_addresses=${encodeURIComponent(tokenAddress)}`;
  const res = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(12_000)
  });
  if (!res.ok) return null;
  const body = (await res.json()) as {
    result?: Record<
      string,
      {
        holder_count?: number | string;
        holders?: Array<{
          address?: string;
          balance?: string;
          percent?: string;
          tag?: string;
          is_contract?: number | string;
        }>;
        total_supply?: string;
      }
    >;
  };
  const key = Object.keys(body.result || {}).find((k) => k.toLowerCase() === tokenAddress.toLowerCase())
    || Object.keys(body.result || {})[0];
  const row = key ? body.result?.[key] : undefined;
  const rows = row?.holders ?? [];
  if (!rows.length) return null;

  const holders = rows.slice(0, 20).map((item, index) => {
    const uiAmount = Number(item.balance || 0);
    const pctFrac = Number(item.percent || 0);
    return {
      address: String(item.address || "").toLowerCase(),
      amount: uiAmount,
      tags: evmHolderTags(item),
      uiAmount: Number.isFinite(uiAmount) ? uiAmount : null,
      pct: Number.isFinite(pctFrac) ? pctFrac * 100 : null,
      rank: index + 1
    };
  }).filter((h) => h.address);

  if (!holders.length) return null;
  return {
    chainId: chainKey === "eth" ? "ethereum" : chainKey,
    address: tokenAddress,
    holders,
    source: "goplus",
    totalSupply: row?.total_supply ? Number(row.total_supply) : null,
    totalHolders: holderCount(row?.holder_count),
    pctBasis: "supply",
    explorerUrl: meta.explorerHolders(tokenAddress)
  };
}

async function fetchEtherscanHolders(chainKey: string, tokenAddress: string): Promise<HoldersResult | null> {
  const key = process.env.ETHERSCAN_API_KEY?.trim();
  const meta = EVM_META[chainKey];
  if (!key || !meta) return null;

  const url = new URL("https://api.etherscan.io/v2/api");
  url.searchParams.set("chainid", String(meta.chainId));
  url.searchParams.set("module", "token");
  url.searchParams.set("action", "tokenholderlist");
  url.searchParams.set("contractaddress", tokenAddress);
  url.searchParams.set("page", "1");
  url.searchParams.set("offset", "20");
  url.searchParams.set("apikey", key);

  const res = await fetch(url, { signal: AbortSignal.timeout(12_000) });
  if (!res.ok) return null;
  const body = (await res.json()) as {
    status?: string;
    message?: string;
    result?: Array<{ TokenHolderAddress?: string; TokenHolderQuantity?: string }> | string;
  };
  if (body.status !== "1" || !Array.isArray(body.result) || body.result.length === 0) {
    return null;
  }

  const decimals = await fetchEtherscanDecimals(meta.chainId, tokenAddress, key).catch(() => 18);
  const rows = body.result.slice(0, 20);
  const amounts = rows.map((row) => Number(row.TokenHolderQuantity || 0));
  const total = amounts.reduce((sum, n) => sum + n, 0);
  const scale = 10 ** decimals;

  const holders = rows.map((row, index) => {
    const amount = amounts[index] ?? 0;
    return {
      address: String(row.TokenHolderAddress || "").toLowerCase(),
      amount,
      uiAmount: amount / scale,
      pct: total > 0 ? (amount / total) * 100 : null,
      rank: index + 1
    };
  });

  return {
    chainId: chainKey === "eth" ? "ethereum" : chainKey,
    address: tokenAddress,
    holders,
    source: "etherscan",
    totalSupply: total || null,
    pctBasis: "top_n",
    explorerUrl: meta.explorerHolders(tokenAddress),
    message: "Share % is of the listed holders page (not always full supply)."
  };
}

async function fetchEtherscanDecimals(chainId: number, tokenAddress: string, apiKey: string): Promise<number> {
  const url = new URL("https://api.etherscan.io/v2/api");
  url.searchParams.set("chainid", String(chainId));
  url.searchParams.set("module", "token");
  url.searchParams.set("action", "tokeninfo");
  url.searchParams.set("contractaddress", tokenAddress);
  url.searchParams.set("apikey", apiKey);
  const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  if (!res.ok) return 18;
  const body = (await res.json()) as {
    status?: string;
    result?: Array<{ divisor?: string; TokenDecimal?: string }> | string;
  };
  if (body.status !== "1" || !Array.isArray(body.result) || !body.result[0]) return 18;
  const raw = body.result[0].TokenDecimal ?? body.result[0].divisor;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= 36 ? n : 18;
}

async function fetchBlockscoutHolders(chainKey: string, tokenAddress: string): Promise<HoldersResult | null> {
  const meta = EVM_META[chainKey];
  if (!meta?.blockscout) return null;

  const tokenUrl = `${meta.blockscout}/api/v2/tokens/${tokenAddress}`;
  const holdersUrl = `${meta.blockscout}/api/v2/tokens/${tokenAddress}/holders`;

  const [tokenRes, holdersRes] = await Promise.all([
    fetch(tokenUrl, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(10_000)
    }).catch(() => null),
    fetch(holdersUrl, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(10_000)
    }).catch(() => null)
  ]);

  if (!holdersRes?.ok) return null;
  const holdersBody = (await holdersRes.json()) as {
    items?: Array<{ address?: { hash?: string }; value?: string }>;
  };
  const items = holdersBody.items ?? [];
  if (items.length === 0) return null;

  let decimals = 18;
  let supplyRaw: number | null = null;
  if (tokenRes?.ok) {
    const tokenBody = (await tokenRes.json()) as {
      decimals?: string | number | null;
      total_supply?: string | null;
    };
    const d = Number(tokenBody.decimals);
    if (Number.isFinite(d) && d >= 0 && d <= 36) decimals = d;
    const supply = Number(tokenBody.total_supply);
    if (Number.isFinite(supply) && supply > 0) supplyRaw = supply;
  }

  const scale = 10 ** decimals;
  const rows = items.slice(0, 20);
  const amounts = rows.map((row) => Number(row.value || 0));
  const topSum = amounts.reduce((sum, n) => sum + n, 0);
  const basis = supplyRaw && supplyRaw > 0 ? supplyRaw : topSum;
  const pctBasis: "supply" | "top_n" = supplyRaw && supplyRaw > 0 ? "supply" : "top_n";

  const holders = rows.map((row, index) => {
    const amount = amounts[index] ?? 0;
    return {
      address: String(row.address?.hash || "").toLowerCase(),
      amount,
      uiAmount: amount / scale,
      pct: basis > 0 ? (amount / basis) * 100 : null,
      rank: index + 1
    };
  });

  return {
    chainId: chainKey === "eth" ? "ethereum" : chainKey,
    address: tokenAddress,
    holders,
    source: "blockscout",
    totalSupply: supplyRaw,
    pctBasis,
    explorerUrl: meta.explorerHolders(tokenAddress),
    message:
      pctBasis === "supply"
        ? undefined
        : "Share % is of the listed holders (full supply unavailable)."
  };
}

async function fetchEthplorerHolders(tokenAddress: string): Promise<HoldersResult | null> {
  const key = process.env.ETHPLORER_API_KEY?.trim() || "freekey";
  const url = `https://api.ethplorer.io/getTopTokenHolders/${tokenAddress}?apiKey=${encodeURIComponent(key)}&limit=20`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return null;
  const body = (await res.json()) as {
    error?: { message?: string };
    holders?: Array<{ address: string; balance: number; share: number }>;
  };
  if (body.error || !body.holders?.length) return null;

  const holders = body.holders.slice(0, 20).map((row, index) => ({
    address: row.address.toLowerCase(),
    amount: row.balance,
    uiAmount: row.balance,
    pct: row.share,
    rank: index + 1
  }));

  return {
    chainId: "ethereum",
    address: tokenAddress,
    holders,
    source: "ethplorer",
    pctBasis: "supply",
    explorerUrl: EVM_META.ethereum.explorerHolders(tokenAddress)
  };
}

async function fetchEvmHolders(chainId: string, tokenAddress: string): Promise<HoldersResult> {
  const chain = chainId.toLowerCase();
  const meta = EVM_META[chain];
  const explorerUrl = meta?.explorerHolders(tokenAddress) ?? null;

  // Prefer free GoPlus (works on Base/eth/etc without explorer keys)
  const goplus = await fetchGoPlusEvmHolders(chain, tokenAddress).catch(() => null);
  if (goplus?.holders.length) return goplus;

  const etherscan = await fetchEtherscanHolders(chain, tokenAddress).catch(() => null);
  if (etherscan?.holders.length) return etherscan;

  const blockscout = await fetchBlockscoutHolders(chain, tokenAddress).catch(() => null);
  if (blockscout?.holders.length) return blockscout;

  if (chain === "ethereum" || chain === "eth") {
    const ethplorer = await fetchEthplorerHolders(tokenAddress).catch(() => null);
    if (ethplorer?.holders.length) return ethplorer;
  }

  return {
    chainId: chain === "eth" ? "ethereum" : chain,
    address: tokenAddress,
    holders: [],
    source: "none",
    explorerUrl,
    message: "Holder list unavailable right now. Open the explorer holders tab below."
  };
}

const BURN_ADDRESSES = new Set([
  "11111111111111111111111111111111",
  "1nc1nerator11111111111111111111111111111111",
  "0x0000000000000000000000000000000000000000",
  "0x000000000000000000000000000000000000dead"
]);

function holderIds(holder: TokenHolder): string[] {
  return [holder.address, holder.ownerAddress, holder.tokenAccount]
    .filter((value): value is string => Boolean(value))
    .map((value) => value.toLowerCase());
}

function isBurnAddress(holder: TokenHolder): boolean {
  return holderIds(holder).some((id) => BURN_ADDRESSES.has(id));
}

function withTags(holder: TokenHolder, tags: HolderTag[], pctBasis?: HoldersResult["pctBasis"]): TokenHolder {
  const next = [...new Set([...(holder.tags ?? []), ...tags])];
  if (isBurnAddress(holder) && !next.includes("Burned")) next.push("Burned");
  const blocked = next.includes("Pool") || next.includes("Locker") || next.includes("Burned");
  if (!blocked && pctBasis === "supply" && typeof holder.pct === "number" && holder.pct >= 1 && !next.includes("Whale")) {
    next.push("Whale");
  }
  return { ...holder, tags: next };
}

function evmHolderTags(item: { tag?: string; is_contract?: number | string }): HolderTag[] {
  const tags: HolderTag[] = [];
  const label = String(item.tag || "").toLowerCase();
  if (/(pool|amm|lp|pair)/.test(label)) tags.push("Pool");
  if (/(burn|dead|black hole)/.test(label)) tags.push("Burned");
  if (item.is_contract === 1 || item.is_contract === "1") tags.push("Contract");
  return tags;
}

async function tagSolanaHolders(mint: string, result: HoldersResult): Promise<HoldersResult> {
  if (!result.holders.length) return result;
  let known: Record<string, { name?: string; type?: string }> = {};
  let creator = "";
  const insiders = new Set<string>();
  const pools = new Set<string>();
  const lockers = new Set<string>();
  let totalHoldersFromReport: number | string | undefined;
  try {
    const res = await fetch(`https://api.rugcheck.xyz/v1/tokens/${encodeURIComponent(mint)}/report`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(15_000)
    });
    if (res.ok) {
      const body = (await res.json()) as {
        creator?: string;
        knownAccounts?: Record<string, { name?: string; type?: string }>;
        topHolders?: Array<{ owner?: string; address?: string; insider?: boolean }>;
        markets?: Array<{ pubkey?: string; liquidityA?: string; liquidityB?: string }>;
        totalHolders?: number | string;
      };
      known = body.knownAccounts ?? {};
      creator = String(body.creator || "");
      totalHoldersFromReport = body.totalHolders;
      for (const [address, info] of Object.entries(known)) {
        const type = String(info?.type || "").toUpperCase();
        if (type === "AMM") pools.add(address.toLowerCase());
        if (type === "LOCKER") lockers.add(address.toLowerCase());
      }
      for (const market of body.markets ?? []) {
        for (const address of [market.pubkey, market.liquidityA, market.liquidityB]) {
          if (address) pools.add(address.toLowerCase());
        }
      }
      for (const holder of body.topHolders ?? []) {
        if (!holder.insider) continue;
        if (holder.owner) insiders.add(holder.owner.toLowerCase());
        if (holder.address) insiders.add(holder.address.toLowerCase());
      }
    }
  } catch {
    /* tags stay limited to burn and whale when the label source is down */
  }

  return {
    ...result,
    totalHolders: result.totalHolders ?? holderCount(totalHoldersFromReport),
    holders: result.holders.map((holder) => {
      const ids = holderIds(holder);
      const tags: HolderTag[] = [];
      if (ids.some((id) => pools.has(id))) tags.push("Pool");
      if (ids.some((id) => lockers.has(id))) tags.push("Locker");
      if (creator && ids.includes(creator.toLowerCase())) tags.push("Creator");
      if (ids.some((id) => insiders.has(id))) tags.push("Insider");
      return withTags(holder, tags, result.pctBasis);
    })
  };
}

async function tagEvmHolders(chain: string, tokenAddress: string, result: HoldersResult): Promise<HoldersResult> {
  if (!result.holders.length) return result;
  const pools = new Set<string>();
  const tagged = new Map<string, HolderTag[]>();
  let totalHolders = result.totalHolders ?? null;
  const meta = EVM_META[chain];
  if (meta) {
    try {
      const res = await fetch(
        `https://api.gopluslabs.io/api/v1/token_security/${meta.chainId}?contract_addresses=${encodeURIComponent(tokenAddress)}`,
        { headers: { accept: "application/json" }, signal: AbortSignal.timeout(12_000) }
      );
      if (res.ok) {
        const body = (await res.json()) as {
          result?: Record<string, {
            holder_count?: number | string;
            holders?: Array<{ address?: string; tag?: string; is_contract?: number | string }>;
            lp_holders?: Array<{ address?: string; tag?: string }>;
          }>;
        };
        const key = Object.keys(body.result || {}).find((item) => item.toLowerCase() === tokenAddress.toLowerCase())
          || Object.keys(body.result || {})[0];
        const row = key ? body.result?.[key] : undefined;
        totalHolders = totalHolders ?? holderCount(row?.holder_count);
        for (const holder of row?.holders ?? []) {
          if (holder.address) tagged.set(holder.address.toLowerCase(), evmHolderTags(holder));
        }
        for (const holder of row?.lp_holders ?? []) {
          if (holder.address) pools.add(holder.address.toLowerCase());
        }
      }
    } catch {
      /* whale and burn tags still apply */
    }
  }
  return {
    ...result,
    totalHolders,
    holders: result.holders.map((holder) => {
      const tags = [...(tagged.get(holder.address.toLowerCase()) ?? holder.tags ?? [])];
      if (pools.has(holder.address.toLowerCase())) tags.push("Pool");
      return withTags(holder, tags, result.pctBasis ?? "supply");
    })
  };
}

export async function fetchTopHolders(chainId: string, address: string): Promise<HoldersResult> {
  const chain = chainId.toLowerCase();
  const addr = address.trim();
  if (!addr) {
    return { chainId, address: addr, holders: [], source: "none", message: "Missing address" };
  }

  const cacheKey = `${chain}:${addr.toLowerCase()}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;
  const stale = cacheGet(cacheKey, true);

  try {
    let result: HoldersResult;
    if (chain === "solana") result = await applyWalletLabels(chain, addr, await tagSolanaHolders(addr, await fetchSolanaHolders(addr)));
    else if (EVM_CHAINS.has(chain)) result = await applyWalletLabels(chain, addr, await tagEvmHolders(chain, addr, await fetchEvmHolders(chain, addr)));
    else {
      result = {
        chainId,
        address: addr,
        holders: [],
        source: "none",
        explorerUrl: null,
        message: `Holder list not supported for ${chain} yet — open the chain explorer.`
      };
    }
    if (stale?.source === "goplus" && result.source !== "goplus") return stale;
    cacheSet(cacheKey, result);
    return result;
  } catch (err) {
    if (stale) return stale;
    return {
      chainId,
      address: addr,
      holders: [],
      source: "none",
      message: friendlyHolderError(err instanceof Error ? err.message : "Holder fetch failed")
    };
  }
}

/** Map Dex / app chain ids to Bubblemaps iframe chain ids (optional outbound link). */
export function bubblemapsChainId(chainId: string): string | null {
  switch (chainId.toLowerCase()) {
    case "solana":
      return "solana";
    case "ethereum":
    case "eth":
      return "eth";
    case "bsc":
      return "bsc";
    case "base":
      return "base";
    case "arbitrum":
      return "arbitrum";
    case "polygon":
      return "polygon";
    case "avalanche":
      return "avalanche";
    case "tron":
      return "tron";
    case "ton":
      return "ton";
    default:
      return null;
  }
}

export function bubblemapsUrl(chainId: string, address: string, partnerId?: string): string | null {
  const chain = bubblemapsChainId(chainId);
  if (!chain || !address) return null;
  const partner = partnerId || process.env.BUBBLEMAPS_PARTNER_ID || "demo";
  return `https://iframe.bubblemaps.io/map?chain=${encodeURIComponent(chain)}&address=${encodeURIComponent(address)}&partnerId=${encodeURIComponent(partner)}`;
}

export function explorerHoldersUrl(chainId: string, address: string): string | null {
  const chain = chainId.toLowerCase();
  if (chain === "solana") return solanaExplorerHolders(address);
  const meta = EVM_META[chain];
  return meta ? meta.explorerHolders(address) : null;
}
