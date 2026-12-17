export type TokenHolder = {
  address: string;
  /** Wallet owner when resolved; otherwise the token-account / holder address. */
  ownerAddress?: string | null;
  amount: number;
  uiAmount: number | null;
  pct: number | null;
  rank: number;
};

export type HoldersResult = {
  chainId: string;
  address: string;
  holders: TokenHolder[];
  source: "solana-rpc" | "helius" | "etherscan" | "blockscout" | "ethplorer" | "none";
  totalSupply?: number | null;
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

function solanaRpcUrl(): string {
  if (process.env.HELIUS_API_KEY) {
    return `https://mainnet.helius-rpc.com/?api-key=${process.env.HELIUS_API_KEY}`;
  }
  return process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
}

function solanaExplorerHolders(mint: string): string {
  return `https://solscan.io/token/${mint}#holders`;
}

async function resolveSolanaOwners(tokenAccounts: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (tokenAccounts.length === 0) return out;
  const rpc = solanaRpcUrl();
  const res = await fetch(rpc, {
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

async function fetchSolanaLargest(mint: string): Promise<HoldersResult> {
  const rpc = solanaRpcUrl();
  const source = process.env.HELIUS_API_KEY ? "helius" : "solana-rpc";
  const explorerUrl = solanaExplorerHolders(mint);
  const res = await fetch(rpc, {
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
    return {
      chainId: "solana",
      address: mint,
      holders: [],
      source,
      explorerUrl,
      message: `RPC ${res.status}`
    };
  }
  const body = (await res.json()) as {
    result?: { value?: Array<{ address: string; amount: string; uiAmount: number | null; decimals: number }> };
    error?: { message?: string };
  };
  if (body.error) {
    return {
      chainId: "solana",
      address: mint,
      holders: [],
      source,
      explorerUrl,
      message: body.error.message || "RPC error"
    };
  }
  const rows = body.result?.value ?? [];
  const total = rows.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const owners = await resolveSolanaOwners(rows.map((row) => row.address)).catch(() => new Map<string, string>());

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
    source,
    totalSupply: total || null,
    pctBasis: "top_n",
    explorerUrl,
    message:
      holders.length > 0
        ? "Share % is of the top token accounts returned by RPC (not full circulating supply)."
        : undefined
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
    message: "Share % is of the listed top holders page (not always full supply)."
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
        : "Share % is of the listed top holders (full supply unavailable)."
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

  const etherscan = await fetchEtherscanHolders(chain, tokenAddress).catch(() => null);
  if (etherscan?.holders.length) return etherscan;

  const blockscout = await fetchBlockscoutHolders(chain, tokenAddress).catch(() => null);
  if (blockscout?.holders.length) return blockscout;

  if (chain === "ethereum" || chain === "eth") {
    const ethplorer = await fetchEthplorerHolders(tokenAddress).catch(() => null);
    if (ethplorer?.holders.length) return ethplorer;
  }

  const needsKey = !process.env.ETHERSCAN_API_KEY?.trim();
  return {
    chainId: chain === "eth" ? "ethereum" : chain,
    address: tokenAddress,
    holders: [],
    source: "none",
    explorerUrl,
    message: needsKey
      ? "No holder index available for this chain yet. Open the explorer holders tab, or set ETHERSCAN_API_KEY (V2) for multi-chain lists."
      : "Holder list unavailable from explorers right now. Open the explorer holders tab below."
  };
}

export async function fetchTopHolders(chainId: string, address: string): Promise<HoldersResult> {
  const chain = chainId.toLowerCase();
  const addr = address.trim();
  if (!addr) {
    return { chainId, address: addr, holders: [], source: "none", message: "Missing address" };
  }
  try {
    if (chain === "solana") return await fetchSolanaLargest(addr);
    if (EVM_CHAINS.has(chain)) return await fetchEvmHolders(chain, addr);
    return {
      chainId,
      address: addr,
      holders: [],
      source: "none",
      explorerUrl: null,
      message: `Holder list not supported for ${chain} yet — open the chain explorer.`
    };
  } catch (err) {
    return {
      chainId,
      address: addr,
      holders: [],
      source: "none",
      message: err instanceof Error ? err.message : "Holder fetch failed"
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
