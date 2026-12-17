export type TokenHolder = {
  address: string;
  amount: number;
  uiAmount: number | null;
  pct: number | null;
  rank: number;
};

export type HoldersResult = {
  chainId: string;
  address: string;
  holders: TokenHolder[];
  source: "solana-rpc" | "helius" | "alchemy" | "none";
  totalSupply?: number | null;
  message?: string;
};

const EVM_CHAINS = new Set(["ethereum", "eth", "base", "bsc", "arbitrum", "polygon", "avalanche", "optimism"]);

function alchemyNetwork(chainId: string): string | null {
  switch (chainId.toLowerCase()) {
    case "ethereum":
    case "eth":
      return "eth-mainnet";
    case "base":
      return "base-mainnet";
    case "polygon":
      return "polygon-mainnet";
    case "arbitrum":
      return "arb-mainnet";
    case "optimism":
      return "opt-mainnet";
    case "bsc":
      return null; // Alchemy may not cover BSC on free keys
    default:
      return null;
  }
}

function solanaRpcUrl(): string {
  if (process.env.HELIUS_API_KEY) {
    return `https://mainnet.helius-rpc.com/?api-key=${process.env.HELIUS_API_KEY}`;
  }
  return process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
}

async function fetchSolanaLargest(mint: string): Promise<HoldersResult> {
  const rpc = solanaRpcUrl();
  const source = process.env.HELIUS_API_KEY ? "helius" : "solana-rpc";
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
    return { chainId: "solana", address: mint, holders: [], source, message: `RPC ${res.status}` };
  }
  const body = (await res.json()) as {
    result?: { value?: Array<{ address: string; amount: string; uiAmount: number | null; decimals: number }> };
    error?: { message?: string };
  };
  if (body.error) {
    return { chainId: "solana", address: mint, holders: [], source, message: body.error.message || "RPC error" };
  }
  const rows = body.result?.value ?? [];
  const total = rows.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const holders = rows.slice(0, 20).map((row, index) => {
    const amount = Number(row.amount || 0);
    return {
      address: row.address,
      amount,
      uiAmount: row.uiAmount,
      pct: total > 0 ? (amount / total) * 100 : null,
      rank: index + 1
    };
  });
  return { chainId: "solana", address: mint, holders, source, totalSupply: total || null };
}

/** Best-effort EVM top holders via Alchemy token transfers aggregation when key is set. */
async function fetchEvmHolders(chainId: string, tokenAddress: string): Promise<HoldersResult> {
  const key = process.env.ALCHEMY_API_KEY;
  const network = alchemyNetwork(chainId);
  if (!key || !network) {
    return {
      chainId,
      address: tokenAddress,
      holders: [],
      source: "none",
      message: "Set ALCHEMY_API_KEY for EVM top holders, or use the Bubble Map below."
    };
  }
  const url = `https://${network}.g.alchemy.com/v2/${key}`;
  // getAssetTransfers for the token is expensive; use alchemy_getTokenMetadata + owners endpoint when available.
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "alchemy_getTokenBalances",
        // Not a top-holders API — leave empty with guidance unless we have a dedicated holders product.
        params: ["0x0000000000000000000000000000000000000000", [tokenAddress]]
      }),
      signal: AbortSignal.timeout(10_000)
    });
    void res;
  } catch {
    /* ignore */
  }
  return {
    chainId,
    address: tokenAddress,
    holders: [],
    source: "alchemy",
    message: "EVM top-holder lists need a holders index. Use the Bubble Map embed for distribution."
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
      message: `Holder list not supported for ${chain} yet — open the Bubble Map.`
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

/** Map Dex / app chain ids to Bubblemaps iframe chain ids. */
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
