export type DexPair = {
  chainId?: string;
  dexId?: string;
  url?: string;
  pairAddress?: string;
  pairCreatedAt?: number;
  baseToken?: { address?: string; name?: string; symbol?: string };
  quoteToken?: { address?: string; name?: string; symbol?: string };
  priceUsd?: string;
  fdv?: number;
  marketCap?: number;
  liquidity?: { usd?: number };
  volume?: { m5?: number; h24?: number; h6?: number; h1?: number };
  priceChange?: { m5?: number; h24?: number; h6?: number; h1?: number };
  txns?: {
    m5?: { buys?: number; sells?: number };
    h24?: { buys?: number; sells?: number };
    h6?: { buys?: number; sells?: number };
    h1?: { buys?: number; sells?: number };
  };
  info?: {
    imageUrl?: string;
    websites?: { url?: string }[];
    socials?: { type?: string; url?: string }[];
  };
};

export type CanonicalToken = {
  chainId: string;
  address: string;
  name: string;
  symbol: string;
  priceUsd: string | null;
  liquidityUsd: number;
  volume24hUsd: number;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  priceChange5m: number | null;
  priceChange1h: number | null;
  priceChange6h: number | null;
  priceChange24h: number | null;
  volume5mUsd: number | null;
  volume1hUsd: number | null;
  volume6hUsd: number | null;
  buys5m: number | null;
  sells5m: number | null;
  buys1h: number | null;
  sells1h: number | null;
  buys6h: number | null;
  sells6h: number | null;
  buys24h: number | null;
  sells24h: number | null;
  pairCreatedAt: number | null;
  dexUrl: string;
  chartUrl: string | null;
  imageUrl: string | null;
  pairAddress: string | null;
  dexId: string | null;
  websites: string[];
  socials: { type: string; url: string }[];
  matchedBy: "address" | "pair" | "search";
};

export type ChainListing = {
  chainId: string;
  address: string;
  name: string;
  symbol: string;
  liquidityUsd: number;
  dexUrl: string;
  pairAddress: string | null;
};

export type TrustReport = {
  level: "ok" | "caution" | "high-risk";
  reasons: string[];
};

export type DexOrder = {
  type?: string;
  status?: string;
  paymentTimestamp?: number;
};

export type TokenProof = {
  paidProfile: boolean;
  communityTakeover: boolean;
  ads: boolean;
  orders: { type: string; status: string }[];
};

export type DexLookupResult = {
  token: CanonicalToken;
  listings: ChainListing[];
};

export type ParsedTokenQuery =
  | { kind: "url"; chainId: string; address: string }
  | { kind: "address"; address: string }
  | { kind: "search"; q: string };

const EVM_ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function normalizeContract(address: string): string {
  return address.startsWith("0x") ? address.toLowerCase() : address;
}

/** Strip copy/paste noise: zero-width chars, "CA:", "contract:", surrounding quotes. */
export function sanitizeTokenQuery(input: string): string {
  return input
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .trim()
    .replace(/^['"]+|['"]+$/g, "")
    .replace(/^(ca|contract|mint|token|address)\s*[:=#]\s*/i, "")
    .trim();
}

export function parseTokenQuery(input: string): ParsedTokenQuery {
  const raw = sanitizeTokenQuery(input);
  try {
    const url = new URL(raw);
    if (url.hostname.replace(/^www\./, "").includes("dexscreener.com")) {
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts[0] === "dex" && parts[1]) {
        return parseTokenQuery(parts.slice(1).join("/"));
      }
      if (parts.length >= 2) {
        return { kind: "url", chainId: parts[0].toLowerCase(), address: parts[1] };
      }
    }
  } catch {
    /* not a URL */
  }
  if (EVM_ADDRESS.test(raw) || SOLANA_ADDRESS.test(raw)) {
    return { kind: "address", address: raw };
  }
  const chainPrefixed = raw.match(/^([a-z0-9]+):(.+)$/i);
  if (chainPrefixed) {
    const chain = chainPrefixed[1].toLowerCase();
    const addr = sanitizeTokenQuery(chainPrefixed[2]);
    // "CA:0x…" is a label, not a DexScreener chain id
    if (chain === "ca" && (EVM_ADDRESS.test(addr) || SOLANA_ADDRESS.test(addr))) {
      return { kind: "address", address: addr };
    }
    if (EVM_ADDRESS.test(addr) || SOLANA_ADDRESS.test(addr)) {
      return { kind: "url", chainId: chain, address: addr };
    }
  }
  return { kind: "search", q: raw };
}

function tokenSide(pair: DexPair, preferredAddress?: string) {
  if (preferredAddress && normalizeContract(pair.quoteToken?.address ?? "") === normalizeContract(preferredAddress)) {
    return pair.quoteToken;
  }
  return pair.baseToken;
}

function toCanonical(pair: DexPair, preferredAddress?: string, matchedBy: CanonicalToken["matchedBy"] = "search"): CanonicalToken | null {
  if (!pair.chainId || !pair.baseToken?.address) return null;
  const token = tokenSide(pair, preferredAddress);
  if (!token?.address) return null;
  const pairAddress = pair.pairAddress ?? null;
  return {
    chainId: pair.chainId,
    address: normalizeContract(token.address),
    name: token.name || token.symbol || "Unknown token",
    symbol: (token.symbol || "TOKEN").slice(0, 12),
    priceUsd: pair.priceUsd ?? null,
    liquidityUsd: pair.liquidity?.usd ?? 0,
    volume24hUsd: pair.volume?.h24 ?? 0,
    fdvUsd: typeof pair.fdv === "number" ? pair.fdv : null,
    marketCapUsd: typeof pair.marketCap === "number" ? pair.marketCap : null,
    priceChange5m: typeof pair.priceChange?.m5 === "number" ? pair.priceChange.m5 : null,
    priceChange1h: typeof pair.priceChange?.h1 === "number" ? pair.priceChange.h1 : null,
    priceChange6h: typeof pair.priceChange?.h6 === "number" ? pair.priceChange.h6 : null,
    priceChange24h: typeof pair.priceChange?.h24 === "number" ? pair.priceChange.h24 : null,
    volume5mUsd: typeof pair.volume?.m5 === "number" ? pair.volume.m5 : null,
    volume1hUsd: typeof pair.volume?.h1 === "number" ? pair.volume.h1 : null,
    volume6hUsd: typeof pair.volume?.h6 === "number" ? pair.volume.h6 : null,
    buys5m: typeof pair.txns?.m5?.buys === "number" ? pair.txns.m5.buys : null,
    sells5m: typeof pair.txns?.m5?.sells === "number" ? pair.txns.m5.sells : null,
    buys1h: typeof pair.txns?.h1?.buys === "number" ? pair.txns.h1.buys : null,
    sells1h: typeof pair.txns?.h1?.sells === "number" ? pair.txns.h1.sells : null,
    buys6h: typeof pair.txns?.h6?.buys === "number" ? pair.txns.h6.buys : null,
    sells6h: typeof pair.txns?.h6?.sells === "number" ? pair.txns.h6.sells : null,
    buys24h: typeof pair.txns?.h24?.buys === "number" ? pair.txns.h24.buys : null,
    sells24h: typeof pair.txns?.h24?.sells === "number" ? pair.txns.h24.sells : null,
    pairCreatedAt: pair.pairCreatedAt ?? null,
    dexUrl: pair.url || `https://dexscreener.com/${pair.chainId}/${pairAddress ?? token.address}`,
    chartUrl: pairAddress ? `https://dexscreener.com/${pair.chainId}/${pairAddress}?embed=1&theme=dark&trades=0&info=0` : null,
    imageUrl: pair.info?.imageUrl ?? null,
    pairAddress,
    dexId: pair.dexId ?? null,
    websites: (pair.info?.websites ?? []).map((site) => site.url).filter((url): url is string => Boolean(url)),
    socials: (pair.info?.socials ?? [])
      .filter((social) => social.url)
      .map((social) => ({ type: social.type || "link", url: social.url as string })),
    matchedBy
  };
}

export function pickCanonicalPair(pairs: DexPair[], preferredAddress?: string): CanonicalToken | null {
  const ranked = [...pairs].sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0));
  const preferred = preferredAddress
    ? ranked.find((pair) => {
        const needle = normalizeContract(preferredAddress);
        return (
          normalizeContract(pair.baseToken?.address ?? "") === needle ||
          normalizeContract(pair.quoteToken?.address ?? "") === needle ||
          normalizeContract(pair.pairAddress ?? "") === needle
        );
      })
    : undefined;
  const pair = preferred ?? ranked[0];
  if (!pair) return null;
  const matchedBy: CanonicalToken["matchedBy"] = preferredAddress
    ? (normalizeContract(pair.pairAddress ?? "") === normalizeContract(preferredAddress) ? "pair" : "address")
    : "search";
  return toCanonical(pair, preferredAddress, matchedBy);
}

export function chainListings(pairs: DexPair[], tokenAddress: string): ChainListing[] {
  const needle = normalizeContract(tokenAddress);
  const byChain = new Map<string, ChainListing>();
  for (const pair of pairs) {
    const token = tokenSide(pair, tokenAddress);
    if (!pair.chainId || !token?.address) continue;
    if (normalizeContract(token.address) !== needle) continue;
    const liquidityUsd = pair.liquidity?.usd ?? 0;
    const current = byChain.get(pair.chainId);
    if (current && current.liquidityUsd >= liquidityUsd) continue;
    byChain.set(pair.chainId, {
      chainId: pair.chainId,
      address: normalizeContract(token.address),
      name: token.name || token.symbol || "Unknown token",
      symbol: (token.symbol || "TOKEN").slice(0, 12),
      liquidityUsd,
      dexUrl: pair.url || `https://dexscreener.com/${pair.chainId}/${pair.pairAddress ?? token.address}`,
      pairAddress: pair.pairAddress ?? null
    });
  }
  return [...byChain.values()].sort((a, b) => b.liquidityUsd - a.liquidityUsd);
}

export function tokenProofFromOrders(orders: DexOrder[]): TokenProof {
  const approved = orders.filter((order) => (order.status || "").toLowerCase() === "approved");
  const types = new Set(approved.map((order) => order.type || ""));
  return {
    paidProfile: types.has("tokenProfile"),
    communityTakeover: types.has("communityTakeover"),
    ads: types.has("tokenAd") || types.has("trendingBarAd"),
    orders: approved.map((order) => ({
      type: order.type || "unknown",
      status: order.status || "approved"
    }))
  };
}

export function tokenTrustSignals(
  token: CanonicalToken,
  ambiguous = false,
  proof?: TokenProof | null
): TrustReport {
  const positives: string[] = [];
  const risks: string[] = [];
  if (proof?.communityTakeover) {
    positives.push("DexScreener community takeover is approved on this mint.");
  }
  if (proof?.paidProfile) {
    positives.push("DexScreener approved token profile for this contract.");
  }
  if (proof?.ads) {
    positives.push("This mint has an approved DexScreener ad or boost.");
  }
  if (ambiguous || token.matchedBy === "search") {
    risks.push("Ticker search is ambiguous. Confirm this exact contract on DexScreener.");
  }
  if (token.liquidityUsd < 10_000) {
    risks.push("Liquidity is under $10k. Thin pools are a common scam/honeypot pattern.");
  } else if (token.liquidityUsd < 50_000) {
    risks.push("Liquidity is under $50k. Treat this mint as high-caution.");
  }
  if (token.pairCreatedAt && Date.now() - token.pairCreatedAt < 24 * 60 * 60 * 1000) {
    risks.push("This pair is less than 24 hours old.");
  }
  if (token.socials.length === 0 && token.websites.length === 0) {
    risks.push("DexScreener lists no website or socials for this pair.");
  }
  const level = risks.some((reason) => reason.includes("under $10k"))
    ? "high-risk"
    : risks.length > 0
      ? "caution"
      : "ok";
  const reasons = [...positives, ...risks];
  if (level === "ok") {
    reasons.push("Highest-liquidity DexScreener market for this contract. Still verify the address before joining any chat.");
  }
  return { level, reasons };
}

export async function fetchDexOrders(
  chainId: string,
  address: string,
  fetcher: typeof fetch = fetch
): Promise<DexOrder[]> {
  try {
    const res = await fetcher(
      `https://api.dexscreener.com/orders/v1/${encodeURIComponent(chainId)}/${encodeURIComponent(address)}`,
      { headers: { accept: "application/json" } }
    );
    if (!res.ok) return [];
    const body = await res.json();
    return Array.isArray(body) ? (body as DexOrder[]) : [];
  } catch {
    return [];
  }
}

function pairsFromBody(body: unknown): DexPair[] {
  if (Array.isArray(body)) return body as DexPair[];
  if (body && typeof body === "object" && Array.isArray((body as { pairs?: unknown }).pairs)) {
    return (body as { pairs: DexPair[] }).pairs;
  }
  return [];
}

function packResult(pairs: DexPair[], preferredAddress?: string): DexLookupResult | null {
  const token = pickCanonicalPair(pairs, preferredAddress);
  if (!token) return null;
  return { token, listings: chainListings(pairs, token.address) };
}

export type DexBoostToken = {
  url: string;
  chainId: string;
  tokenAddress: string;
  amount: number;
  totalAmount: number;
  icon: string | null;
  header: string | null;
  openGraph: string | null;
  description: string | null;
};

function asBoostToken(row: unknown): DexBoostToken | null {
  if (!row || typeof row !== "object") return null;
  const item = row as Record<string, unknown>;
  const chainId = typeof item.chainId === "string" ? item.chainId.trim().toLowerCase() : "";
  const tokenAddress = typeof item.tokenAddress === "string" ? item.tokenAddress.trim() : "";
  if (!chainId || !tokenAddress) return null;
  const icon = typeof item.icon === "string" ? item.icon : null;
  const header = typeof item.header === "string" ? item.header : null;
  const openGraph = typeof item.openGraph === "string" ? item.openGraph : null;
  return {
    url: typeof item.url === "string" ? item.url : `https://dexscreener.com/${chainId}/${tokenAddress}`,
    chainId,
    tokenAddress,
    amount: Number(item.amount) || 0,
    totalAmount: Number(item.totalAmount) || Number(item.amount) || 0,
    icon: icon && /^https?:\/\//i.test(icon) ? icon : null,
    header: header && /^https?:\/\//i.test(header) ? header : null,
    openGraph: openGraph && /^https?:\/\//i.test(openGraph) ? openGraph : null,
    description: typeof item.description === "string" ? item.description : null
  };
}

async function fetchDexBoostList(
  url: string,
  fetcher: typeof fetch = fetch
): Promise<DexBoostToken[]> {
  let res: Response;
  try {
    res = await fetcher(url, {
      headers: { accept: "application/json", "user-agent": "ShillOps/1.0" },
      signal: AbortSignal.timeout(12_000)
    });
  } catch {
    return [];
  }
  if (!res.ok) return [];
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return [];
  }
  if (!Array.isArray(body)) return [];
  const out: DexBoostToken[] = [];
  const seen = new Set<string>();
  for (const row of body) {
    const boost = asBoostToken(row);
    if (!boost) continue;
    const key = `${boost.chainId}:${normalizeContract(boost.tokenAddress)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(boost);
  }
  return out;
}

/** Tokens with the most active DexScreener boosts (public trending proxy). */
export async function fetchDexTopBoosts(
  fetcher: typeof fetch = fetch
): Promise<DexBoostToken[]> {
  return fetchDexBoostList("https://api.dexscreener.com/token-boosts/top/v1", fetcher);
}

/** Newest boosted tokens (fills chains under-represented in top boosts). */
export async function fetchDexLatestBoosts(
  fetcher: typeof fetch = fetch
): Promise<DexBoostToken[]> {
  return fetchDexBoostList("https://api.dexscreener.com/token-boosts/latest/v1", fetcher);
}

/**
 * Merge Dex discovery feeds into one multi-chain catalog.
 * Official DexScreener public APIs do not expose the full trending screener —
 * top/latest boosts + latest/recent profiles are the broadest no-key sources.
 * Rank preference: higher active boost first; unboosted profiles keep source order.
 */
export async function fetchDexTrendingCatalog(
  fetcher: typeof fetch = fetch
): Promise<DexBoostToken[]> {
  const settled = await Promise.allSettled([
    fetchDexTopBoosts(fetcher),
    fetchDexLatestBoosts(fetcher),
    fetchDexBoostList("https://api.dexscreener.com/token-profiles/latest/v1", fetcher),
    fetchDexBoostList("https://api.dexscreener.com/token-profiles/recent-updates/v1", fetcher)
  ]);
  const [top, latest, profiles, recent] = settled.map((result) =>
    result.status === "fulfilled" ? result.value : []
  );

  const byMint = new Map<string, DexBoostToken>();
  const prefer = (next: DexBoostToken) => {
    const key = `${next.chainId}:${normalizeContract(next.tokenAddress)}`;
    const prev = byMint.get(key);
    if (!prev) {
      byMint.set(key, next);
      return;
    }
    const prevScore = prev.totalAmount || prev.amount || 0;
    const nextScore = next.totalAmount || next.amount || 0;
    if (nextScore > prevScore) {
      byMint.set(key, {
        ...next,
        icon: next.icon || prev.icon,
        header: next.header || prev.header,
        openGraph: next.openGraph || prev.openGraph,
        description: next.description || prev.description
      });
      return;
    }
    byMint.set(key, {
      ...prev,
      icon: prev.icon || next.icon,
      header: prev.header || next.header,
      openGraph: prev.openGraph || next.openGraph,
      description: prev.description || next.description
    });
  };

  // Prefer boost-ranked feeds first so sort stays boost-aware.
  for (const row of [...top, ...latest, ...profiles, ...recent]) prefer(row);

  return [...byMint.values()].sort(
    (a, b) => (b.totalAmount || b.amount || 0) - (a.totalAmount || a.amount || 0)
  );
}

export type DexTokenMeta = {
  chainId: string;
  address: string;
  name: string;
  symbol: string;
  imageUrl: string | null;
  /** Best-pair market stats from DexScreener (for trending lists). */
  marketCapUsd: number | null;
  volume1hUsd: number | null;
  volume6hUsd: number | null;
  volume24hUsd: number;
  liquidityUsd: number;
  priceChange1h: number | null;
  priceChange6h: number | null;
  priceChange24h: number | null;
  pairCreatedAt: number | null;
};

function numOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Resolve name/symbol + market stats for many token addresses (comma-batched). */
export async function fetchDexTokenMetas(
  addresses: string[],
  fetcher: typeof fetch = fetch
): Promise<Map<string, DexTokenMeta>> {
  const map = new Map<string, DexTokenMeta>();
  const unique = [...new Set(addresses.map((a) => a.trim()).filter(Boolean))];
  const chunkSize = 30;
  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize);
    try {
      const res = await fetcher(
        `https://api.dexscreener.com/latest/dex/tokens/${chunk.map(encodeURIComponent).join(",")}`,
        { headers: { accept: "application/json", "user-agent": "ShillOps/1.0" } }
      );
      if (!res.ok) continue;
      const pairs = pairsFromBody(await res.json());
      for (const pair of pairs) {
        const token = toCanonical(pair, undefined, "address");
        if (!token) continue;
        const key = `${token.chainId}:${normalizeContract(token.address)}`;
        const next: DexTokenMeta = {
          chainId: token.chainId,
          address: token.address,
          name: token.name,
          symbol: token.symbol,
          imageUrl: token.imageUrl,
          marketCapUsd: token.marketCapUsd ?? token.fdvUsd,
          volume1hUsd: numOrNull(pair.volume?.h1),
          volume6hUsd: numOrNull(pair.volume?.h6),
          volume24hUsd: token.volume24hUsd,
          liquidityUsd: token.liquidityUsd,
          priceChange1h: numOrNull(pair.priceChange?.h1),
          priceChange6h: numOrNull(pair.priceChange?.h6),
          priceChange24h: token.priceChange24h,
          pairCreatedAt: token.pairCreatedAt
        };
        const existing = map.get(key);
        // Prefer the deeper liquidity pair (same rule as pickCanonicalPair).
        if (!existing || next.liquidityUsd > (existing.liquidityUsd || 0)) {
          map.set(key, next);
        }
      }
    } catch {
      /* ignore chunk failures */
    }
  }
  return map;
}

export async function lookupDexToken(
  query: string,
  fetcher: typeof fetch = fetch
): Promise<DexLookupResult | null> {
  const parsed = parseTokenQuery(query);
  const headers = { accept: "application/json" };
  if (parsed.kind === "url") {
    const pairRes = await fetcher(`https://api.dexscreener.com/latest/dex/pairs/${parsed.chainId}/${parsed.address}`, { headers });
    const pairBody = pairRes.ok ? await pairRes.json() : null;
    const fromPair = packResult(pairsFromBody(pairBody), parsed.address);
    if (fromPair) return fromPair;
    const tokenRes = await fetcher(`https://api.dexscreener.com/latest/dex/tokens/${parsed.address}`, { headers });
    const tokenBody = tokenRes.ok ? await tokenRes.json() : null;
    return packResult(pairsFromBody(tokenBody), parsed.address);
  }
  if (parsed.kind === "address") {
    const tokenRes = await fetcher(`https://api.dexscreener.com/latest/dex/tokens/${parsed.address}`, { headers });
    const tokenBody = tokenRes.ok ? await tokenRes.json() : null;
    return packResult(pairsFromBody(tokenBody), parsed.address);
  }
  const searchRes = await fetcher(`https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(parsed.q)}`, { headers });
  const searchBody = searchRes.ok ? await searchRes.json() : null;
  return packResult(pairsFromBody(searchBody));
}
