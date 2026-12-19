type HolderTag = "Pool" | "Whale" | "Creator" | "Insider" | "Locker" | "Burned" | "Contract" | "KOL" | "Smart money" | "Bundle";

type TokenHolder = {
  address: string;
  ownerAddress?: string | null;
  tokenAccount?: string | null;
  amount: number;
  uiAmount: number | null;
  pct: number | null;
  rank: number;
  tags?: HolderTag[];
};

type LabelHit = {
  address: string;
  tags: HolderTag[];
  pct: number | null;
  amount: number | null;
};

const labelCache = new Map<string, { at: number; hits: LabelHit[] }>();
const LABEL_TTL_MS = 10 * 60_000;

const CABALSPY_CHAIN: Record<string, string> = {
  solana: "solana",
  ethereum: "eth",
  eth: "eth",
  base: "base",
  bsc: "bnb"
};

function cabalspyBase(): string | null {
  if (process.env.CABALSPY_API_KEY?.trim()) return "https://api.cabalspy.xyz";
  if (process.env.NODE_ENV === "production") return null;
  return "https://demo-api.cabalspy.xyz";
}

async function fetchJson(url: string, headers: Record<string, string> = {}): Promise<Record<string, unknown> | null> {
  const res = await fetch(url, {
    headers: { accept: "application/json", ...headers },
    signal: AbortSignal.timeout(12_000)
  });
  if (!res.ok) return null;
  const body = await res.json();
  return body && typeof body === "object" ? body as Record<string, unknown> : null;
}

function cabalspyHeaders(): Record<string, string> {
  const key = process.env.CABALSPY_API_KEY?.trim();
  return key ? { authorization: `Bearer ${key}` } : {};
}

async function cabalspyHolders(chain: string, mint: string, type: "kol" | "smart"): Promise<LabelHit[]> {
  const base = cabalspyBase();
  const blockchain = CABALSPY_CHAIN[chain];
  if (!base || !blockchain) return [];
  const body = await fetchJson(
    `${base}/v1/tokens/holders?blockchain=${blockchain}&mint=${encodeURIComponent(mint)}&type=${type}&limit=50`,
    cabalspyHeaders()
  );
  const data = body?.data && typeof body.data === "object" ? body.data as { holders?: unknown } : null;
  const rows = Array.isArray(data?.holders) ? data.holders : [];
  const tag: HolderTag = type === "kol" ? "KOL" : "Smart money";
  const hits: LabelHit[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const profile = (row as { profile?: { wallet_address?: string } }).profile;
    const holdings = (row as { holdings?: { still_holding?: boolean; supply_pct?: number; token_amount?: number } }).holdings;
    const address = String(profile?.wallet_address || "").trim();
    if (!address || holdings?.still_holding === false) continue;
    if (!(Number(holdings?.token_amount) > 0) && holdings?.still_holding !== true) continue;
    hits.push({
      address,
      tags: [tag],
      pct: typeof holdings?.supply_pct === "number" ? holdings.supply_pct : null,
      amount: typeof holdings?.token_amount === "number" ? holdings.token_amount : null
    });
  }
  return hits;
}

async function cabalspyBundles(mint: string): Promise<LabelHit[]> {
  const base = cabalspyBase();
  if (!base) return [];
  const body = await fetchJson(
    `${base}/v1/bundle?blockchain=solana&mint=${encodeURIComponent(mint)}`,
    cabalspyHeaders()
  );
  const data = body?.data && typeof body.data === "object" ? body.data as { bundles?: unknown } : null;
  const bundles = Array.isArray(data?.bundles) ? data.bundles : [];
  const hits: LabelHit[] = [];
  for (const bundle of bundles) {
    const wallets = bundle && typeof bundle === "object" ? (bundle as { bundle_wallets?: unknown }).bundle_wallets : null;
    if (!Array.isArray(wallets)) continue;
    for (const wallet of wallets) {
      const address = wallet && typeof wallet === "object" ? String((wallet as { address?: string }).address || "").trim() : "";
      if (address) hits.push({ address, tags: ["Bundle"], pct: null, amount: null });
    }
  }
  return hits;
}

async function orbitxLabels(mint: string): Promise<LabelHit[]> {
  const hits: LabelHit[] = [];
  try {
    const directoryBody = await fetchJson("https://www.orbitx.world/api/ogdex/kols?directory=1");
    const directory = directoryBody?.directory && typeof directoryBody.directory === "object"
      ? directoryBody.directory as Record<string, { status?: string; address?: string }>
      : {};
    for (const [address, row] of Object.entries(directory)) {
      if (row?.status === "active") hits.push({ address: row.address || address, tags: ["KOL"], pct: null, amount: null });
    }
  } catch {
    /* directory is optional */
  }
  try {
    const xray = await fetchJson(`https://www.orbitx.world/api/ogdex/xray?mint=${encodeURIComponent(mint)}`);
    const bundles = xray?.bundles && typeof xray.bundles === "object" ? xray.bundles as { clusters?: unknown } : null;
    const clusters = Array.isArray(bundles?.clusters) ? bundles.clusters : [];
    for (const cluster of clusters) {
      const wallets = Array.isArray(cluster)
        ? cluster
        : cluster && typeof cluster === "object" && Array.isArray((cluster as { wallets?: unknown }).wallets)
          ? (cluster as { wallets: unknown[] }).wallets
          : [];
      for (const wallet of wallets) {
        const address = typeof wallet === "string"
          ? wallet
          : wallet && typeof wallet === "object"
            ? String((wallet as { address?: string; wallet?: string }).address || (wallet as { wallet?: string }).wallet || "")
            : "";
        if (address) hits.push({ address, tags: ["Bundle"], pct: null, amount: null });
      }
    }
  } catch {
    /* bundle trace is optional */
  }
  try {
    const token = await fetchJson(`https://www.orbitx.world/api/ogdex/token?mint=${encodeURIComponent(mint)}`);
    const intel = token?.intel && typeof token.intel === "object" ? token.intel as { trades?: unknown } : null;
    const trades = Array.isArray(intel?.trades) ? intel.trades : [];
    const buys = new Map<number, Set<string>>();
    for (const trade of trades) {
      if (!trade || typeof trade !== "object") continue;
      const row = trade as { side?: string; time?: number; owner?: string };
      if (row.side !== "buy" || typeof row.time !== "number" || !row.owner) continue;
      const set = buys.get(row.time) ?? new Set<string>();
      set.add(row.owner);
      buys.set(row.time, set);
    }
    for (const owners of buys.values()) {
      if (owners.size < 3) continue;
      for (const address of owners) hits.push({ address, tags: ["Bundle"], pct: null, amount: null });
    }
  } catch {
    /* recent trades are optional */
  }
  return hits;
}

function sameAddress(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

function holderMatches(holder: TokenHolder, address: string): boolean {
  return [holder.address, holder.ownerAddress, holder.tokenAccount]
    .filter((value): value is string => Boolean(value))
    .some((value) => sameAddress(value, address));
}

export async function applyWalletLabels<T extends { holders: TokenHolder[] }>(chain: string, mint: string, result: T): Promise<T> {
  if (!result.holders.length) return result;
  const cacheKey = `${chain}:${mint.toLowerCase()}`;
  const cached = labelCache.get(cacheKey);
  let hits = cached && Date.now() - cached.at < LABEL_TTL_MS ? cached.hits : null;
  if (!hits) {
    const collected: LabelHit[] = [];
    try {
      collected.push(...await cabalspyHolders(chain, mint, "kol"));
      collected.push(...await cabalspyHolders(chain, mint, "smart"));
      if (chain === "solana") collected.push(...await cabalspyBundles(mint));
    } catch {
      /* tracked-wallet labels are optional */
    }
    if (chain === "solana") {
      try {
        collected.push(...await orbitxLabels(mint));
      } catch {
        /* fallback labels are optional */
      }
    }
    hits = collected;
    labelCache.set(cacheKey, { at: Date.now(), hits });
  }

  const holders = result.holders.map((holder) => {
    const tags = [...(holder.tags ?? [])];
    for (const hit of hits) {
      if (!holderMatches(holder, hit.address)) continue;
      for (const tag of hit.tags) if (!tags.includes(tag)) tags.push(tag);
    }
    return { ...holder, tags };
  });

  for (const hit of hits) {
    if (!hit.tags.includes("KOL") && !hit.tags.includes("Smart money")) continue;
    if (holders.some((holder) => holderMatches(holder, hit.address))) continue;
    if (!(Number(hit.amount) > 0) && hit.pct == null) continue;
    holders.push({
      address: hit.address,
      ownerAddress: hit.address,
      amount: hit.amount ?? 0,
      uiAmount: hit.amount,
      pct: hit.pct,
      rank: holders.length + 1,
      tags: hit.tags
    });
  }

  return { ...result, holders };
}

export function clearHolderLabelCache() {
  labelCache.clear();
}
