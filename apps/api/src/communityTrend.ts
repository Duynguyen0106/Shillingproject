import { FeedPostKind, type PrismaClient } from "@prisma/client";
import {
  fetchDexTokenMetas,
  fetchDexTrendingCatalog,
  normalizeContract,
  type DexBoostToken
} from "./dexscreener";

export const TREND_WINDOWS = ["1h", "6h", "24h"] as const;
export type TrendWindow = (typeof TREND_WINDOWS)[number];
export type TrendSource = "dexscreener" | "community";
export type TrendSourceMode = "auto" | TrendSource;

/** Switch from Dex bootstrap → community framework once this many communities clear gates. */
export const COMMUNITY_TREND_SWITCH_MIN = Math.max(
  1,
  Number(process.env.COMMUNITY_TREND_SWITCH_MIN) || 8
);

export const TREND_WEIGHTS = {
  joins: 0.3,
  activity: 0.35,
  mentions: 0.25,
  velocity: 0.1
} as const;

/** Common DexScreener chain ids used for filter tabs. */
export const TREND_CHAINS = [
  "solana",
  "ethereum",
  "bsc",
  "base",
  "arbitrum",
  "polygon",
  "avalanche",
  "optimism"
] as const;

export type TrendChainFilter = "all" | (typeof TREND_CHAINS)[number] | string;

export type CommunityTrendInput = {
  id: string;
  name: string;
  ticker: string;
  description: string | null;
  chainId: string | null;
  contractAddress: string | null;
  imageUrl: string | null;
  xCommunityUrl: string | null;
  memberCount: number;
  joins: number;
  activity: number;
  mentions: number;
  priorJoins: number;
  priorActivity: number;
  priorMentions: number;
};

export type TrendRow = {
  rank: number;
  communityId: string | null;
  name: string;
  ticker: string;
  chainId: string;
  contractAddress: string;
  imageUrl: string | null;
  memberCount: number;
  joinsDelta: number;
  activityCount: number;
  mentionCount: number;
  trendScore: number;
  velocity: number;
  href: string;
  source: TrendSource;
  /** DexScreener active boost total when source=dexscreener */
  boostAmount: number | null;
  /** Dex pair market stats (null on community-sourced rows). */
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  liquidityUsd: number | null;
  priceChange24h: number | null;
  pairCreatedAt: number | null;
};

export function parseTrendWindow(raw: unknown): TrendWindow {
  const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if ((TREND_WINDOWS as readonly string[]).includes(value)) return value as TrendWindow;
  return "6h";
}

export function windowMs(window: TrendWindow): number {
  if (window === "1h") return 60 * 60_000;
  if (window === "24h") return 24 * 60 * 60_000;
  return 6 * 60 * 60_000;
}

const CHAIN_ALIASES: Record<string, string> = {
  sol: "solana",
  eth: "ethereum",
  ether: "ethereum",
  matic: "polygon",
  avax: "avalanche",
  arb: "arbitrum",
  op: "optimism",
  bnb: "bsc"
};

export function normalizeTrendChainId(raw: string): string {
  const value = raw.trim().toLowerCase();
  return CHAIN_ALIASES[value] ?? value;
}

export function parseTrendChain(raw: unknown): TrendChainFilter {
  if (typeof raw !== "string") return "all";
  const value = raw.trim().toLowerCase();
  if (!value || value === "all") return "all";
  return normalizeTrendChainId(value);
}

export function isKnownChain(chainId: string | null | undefined): boolean {
  if (!chainId) return false;
  const normalized = chainId.trim().toLowerCase();
  return normalized.length > 0 && /^[a-z0-9_-]+$/.test(normalized);
}

export function isEligible(input: CommunityTrendInput): boolean {
  const chain = input.chainId?.trim() ?? "";
  const ca = input.contractAddress?.trim() ?? "";
  if (!isKnownChain(chain) || !ca) return false;

  const ticker = input.ticker?.trim() ?? "";
  if (!ticker) return false;

  const hasProfile = Boolean(
    (input.description && input.description.trim()) ||
      (input.imageUrl && input.imageUrl.trim()) ||
      (input.xCommunityUrl && input.xCommunityUrl.trim())
  );
  if (!hasProfile) return false;

  const hasSignal = input.joins >= 1 || input.activity >= 1 || input.mentions >= 1;
  if (!hasSignal) return false;

  if (input.memberCount < 2 && input.activity < 3) return false;

  return true;
}

/** Soft log normalize against cohort max → 0..1 */
export function normalizeLog(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0;
  return Math.log1p(value) / Math.log1p(max);
}

export function velocityRatio(current: number, prior: number): number {
  if (current <= 0 && prior <= 0) return 0;
  if (prior <= 0) return 1;
  // Cap acceleration signal so a single spike cannot dominate.
  return Math.min(current / prior, 3) / 3;
}

export function scoreCommunity(
  input: CommunityTrendInput,
  maxes: { joins: number; activity: number; mentions: number }
): { trendScore: number; velocity: number } {
  const joinsN = normalizeLog(input.joins, maxes.joins);
  const activityN = normalizeLog(input.activity, maxes.activity);
  const mentionsN = normalizeLog(input.mentions, maxes.mentions);
  const currentTotal = input.joins + input.activity + input.mentions;
  const priorTotal = input.priorJoins + input.priorActivity + input.priorMentions;
  const velocity = velocityRatio(currentTotal, priorTotal);

  const trendScore =
    100 *
    (joinsN * TREND_WEIGHTS.joins +
      activityN * TREND_WEIGHTS.activity +
      mentionsN * TREND_WEIGHTS.mentions +
      velocity * TREND_WEIGHTS.velocity);

  return {
    trendScore: Math.round(trendScore * 10) / 10,
    velocity: Math.round(velocity * 1000) / 1000
  };
}

export function rankTrending(inputs: CommunityTrendInput[], limit = 50): TrendRow[] {
  const eligible = inputs.filter(isEligible);
  const maxes = {
    joins: Math.max(0, ...eligible.map((c) => c.joins)),
    activity: Math.max(0, ...eligible.map((c) => c.activity)),
    mentions: Math.max(0, ...eligible.map((c) => c.mentions))
  };

  const scored = eligible.map((c) => {
    const { trendScore, velocity } = scoreCommunity(c, maxes);
    const chainId = (c.chainId ?? "").trim();
    const contractAddress = (c.contractAddress ?? "").trim();
    return {
      communityId: c.id,
      name: c.name,
      ticker: c.ticker,
      chainId,
      contractAddress,
      imageUrl: c.imageUrl,
      memberCount: c.memberCount,
      joinsDelta: c.joins,
      activityCount: c.activity,
      mentionCount: c.mentions,
      trendScore,
      velocity,
      href: `/c/${encodeURIComponent(chainId)}/${encodeURIComponent(contractAddress)}`,
      source: "community" as const,
      boostAmount: null as number | null,
      marketCapUsd: null as number | null,
      volume24hUsd: null as number | null,
      liquidityUsd: null as number | null,
      priceChange24h: null as number | null,
      pairCreatedAt: null as number | null,
      _joins: c.joins,
      _activity: c.activity,
      _mentions: c.mentions
    };
  });

  scored.sort((a, b) => {
    if (b.trendScore !== a.trendScore) return b.trendScore - a.trendScore;
    if (b._mentions !== a._mentions) return b._mentions - a._mentions;
    if (b._joins !== a._joins) return b._joins - a._joins;
    if (b._activity !== a._activity) return b._activity - a._activity;
    return b.memberCount - a.memberCount;
  });

  return scored.slice(0, Math.max(0, limit)).map((row, idx) => {
    const { _joins, _activity, _mentions, ...rest } = row;
    void _joins;
    void _activity;
    void _mentions;
    return { ...rest, rank: idx + 1 };
  });
}

function bump(map: Map<string, number>, id: string, n = 1) {
  map.set(id, (map.get(id) ?? 0) + n);
}

function countMapFromGroup(
  rows: Array<{ communityId: string; _count: { _all?: number; id?: number } }>
): Map<string, number> {
  const map = new Map<string, number>();
  for (const row of rows) {
    const count = row._count.id ?? row._count._all ?? 0;
    map.set(row.communityId, count);
  }
  return map;
}

type TrendPrisma = Pick<
  PrismaClient,
  "community" | "communityMember" | "feedShill" | "feedPost" | "missionClaim" | "submission"
>;

/**
 * Load windowed join / activity / mention metrics for trending.
 * Activity = shills + mission claims + submissions + focus raids started in window.
 */
export async function loadCommunityTrendInputs(
  prisma: TrendPrisma,
  opts: { window: TrendWindow; chain?: TrendChainFilter; now?: Date }
): Promise<CommunityTrendInput[]> {
  const now = opts.now ?? new Date();
  const ms = windowMs(opts.window);
  const windowStart = new Date(now.getTime() - ms);
  const priorStart = new Date(now.getTime() - 2 * ms);
  const chain = opts.chain ?? "all";

  const communities = await prisma.community.findMany({
    where:
      chain === "all"
        ? undefined
        : {
            OR: [
              { chainId: chain },
              // Accept legacy short aliases still stored in older rows.
              ...(chain === "solana" ? [{ chainId: "sol" }] : []),
              ...(chain === "ethereum" ? [{ chainId: "eth" }, { chainId: "ether" }] : [])
            ]
          },
    include: {
      _count: { select: { members: true } }
    }
  });
  if (communities.length === 0) return [];

  const ids = communities.map((c) => c.id);

  const [
    joinsNow,
    joinsPrior,
    shillsNow,
    shillsPrior,
    mentionsNow,
    mentionsPrior,
    claimsNow,
    claimsPrior,
    submissionsNow,
    submissionsPrior
  ] = await Promise.all([
    prisma.communityMember.groupBy({
      by: ["communityId"],
      where: { communityId: { in: ids }, joinedAt: { gte: windowStart } },
      _count: { id: true }
    }),
    prisma.communityMember.groupBy({
      by: ["communityId"],
      where: { communityId: { in: ids }, joinedAt: { gte: priorStart, lt: windowStart } },
      _count: { id: true }
    }),
    prisma.feedShill.groupBy({
      by: ["communityId"],
      where: { communityId: { in: ids }, createdAt: { gte: windowStart } },
      _count: { id: true }
    }),
    prisma.feedShill.groupBy({
      by: ["communityId"],
      where: { communityId: { in: ids }, createdAt: { gte: priorStart, lt: windowStart } },
      _count: { id: true }
    }),
    prisma.feedPost.groupBy({
      by: ["communityId"],
      where: {
        communityId: { in: ids },
        kind: FeedPostKind.MENTION,
        postedAt: { gte: windowStart }
      },
      _count: { id: true }
    }),
    prisma.feedPost.groupBy({
      by: ["communityId"],
      where: {
        communityId: { in: ids },
        kind: FeedPostKind.MENTION,
        postedAt: { gte: priorStart, lt: windowStart }
      },
      _count: { id: true }
    }),
    prisma.missionClaim.findMany({
      where: { claimedAt: { gte: windowStart }, mission: { communityId: { in: ids } } },
      select: { mission: { select: { communityId: true } } }
    }),
    prisma.missionClaim.findMany({
      where: {
        claimedAt: { gte: priorStart, lt: windowStart },
        mission: { communityId: { in: ids } }
      },
      select: { mission: { select: { communityId: true } } }
    }),
    prisma.submission.findMany({
      where: { submittedAt: { gte: windowStart }, task: { mission: { communityId: { in: ids } } } },
      select: { task: { select: { mission: { select: { communityId: true } } } } }
    }),
    prisma.submission.findMany({
      where: {
        submittedAt: { gte: priorStart, lt: windowStart },
        task: { mission: { communityId: { in: ids } } }
      },
      select: { task: { select: { mission: { select: { communityId: true } } } } }
    })
  ]);

  const joinsMap = countMapFromGroup(joinsNow);
  const joinsPriorMap = countMapFromGroup(joinsPrior);
  const shillsMap = countMapFromGroup(shillsNow);
  const shillsPriorMap = countMapFromGroup(shillsPrior);
  const mentionsMap = countMapFromGroup(mentionsNow);
  const mentionsPriorMap = countMapFromGroup(mentionsPrior);

  const claimsMap = new Map<string, number>();
  for (const row of claimsNow) bump(claimsMap, row.mission.communityId);
  const claimsPriorMap = new Map<string, number>();
  for (const row of claimsPrior) bump(claimsPriorMap, row.mission.communityId);

  const submissionsMap = new Map<string, number>();
  for (const row of submissionsNow) bump(submissionsMap, row.task.mission.communityId);
  const submissionsPriorMap = new Map<string, number>();
  for (const row of submissionsPrior) bump(submissionsPriorMap, row.task.mission.communityId);

  return communities.map((c) => {
    const focusNow = c.focusAt && c.focusAt >= windowStart && c.focusAt <= now ? 1 : 0;
    const focusPrior =
      c.focusAt && c.focusAt >= priorStart && c.focusAt < windowStart ? 1 : 0;
    const activity =
      (shillsMap.get(c.id) ?? 0) +
      (claimsMap.get(c.id) ?? 0) +
      (submissionsMap.get(c.id) ?? 0) +
      focusNow;
    const priorActivity =
      (shillsPriorMap.get(c.id) ?? 0) +
      (claimsPriorMap.get(c.id) ?? 0) +
      (submissionsPriorMap.get(c.id) ?? 0) +
      focusPrior;

    return {
      id: c.id,
      name: c.name,
      ticker: c.ticker,
      description: c.description,
      chainId: c.chainId,
      contractAddress: c.contractAddress,
      imageUrl: c.imageUrl,
      xCommunityUrl: c.xCommunityUrl,
      memberCount: c._count.members,
      joins: joinsMap.get(c.id) ?? 0,
      activity,
      mentions: mentionsMap.get(c.id) ?? 0,
      priorJoins: joinsPriorMap.get(c.id) ?? 0,
      priorActivity,
      priorMentions: mentionsPriorMap.get(c.id) ?? 0
    };
  });
}

export function parseTrendSourceMode(raw: unknown): TrendSourceMode {
  const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (value === "community" || value === "dexscreener") return value;
  const env = (process.env.TREND_SOURCE || "auto").trim().toLowerCase();
  if (env === "community" || env === "dexscreener") return env;
  return "auto";
}

function mintKey(chainId: string, address: string): string {
  return `${normalizeTrendChainId(chainId)}:${normalizeContract(address)}`;
}

export function rankDexBoosts(
  boosts: Array<{
    boost: DexBoostToken;
    name: string;
    ticker: string;
    imageUrl: string | null;
    communityId: string | null;
    memberCount: number;
    marketCapUsd?: number | null;
    volume24hUsd?: number | null;
    liquidityUsd?: number | null;
    priceChange24h?: number | null;
    pairCreatedAt?: number | null;
  }>,
  limit = 50
): TrendRow[] {
  const maxBoost = Math.max(1, ...boosts.map((b) => b.boost.totalAmount || b.boost.amount || 0));
  const sorted = [...boosts].sort(
    (a, b) =>
      (b.boost.totalAmount || b.boost.amount || 0) - (a.boost.totalAmount || a.boost.amount || 0)
  );
  return sorted.slice(0, Math.max(0, limit)).map((item, idx) => {
    const amount = item.boost.totalAmount || item.boost.amount || 0;
    const chainId = item.boost.chainId;
    const contractAddress = item.boost.tokenAddress;
    return {
      rank: idx + 1,
      communityId: item.communityId,
      name: item.name,
      ticker: item.ticker,
      chainId,
      contractAddress,
      imageUrl: item.imageUrl || item.boost.openGraph || item.boost.header || item.boost.icon,
      memberCount: item.memberCount,
      joinsDelta: 0,
      activityCount: 0,
      mentionCount: 0,
      trendScore: Math.round(normalizeLog(amount, maxBoost) * 1000) / 10,
      velocity: 0,
      href: `/c/${encodeURIComponent(chainId)}/${encodeURIComponent(contractAddress)}`,
      source: "dexscreener" as const,
      boostAmount: amount,
      marketCapUsd: item.marketCapUsd ?? null,
      volume24hUsd: item.volume24hUsd ?? null,
      liquidityUsd: item.liquidityUsd ?? null,
      priceChange24h: item.priceChange24h ?? null,
      pairCreatedAt: item.pairCreatedAt ?? null
    };
  });
}

async function loadDexBootstrapRows(
  prisma: TrendPrisma,
  opts: { chain: TrendChainFilter; limit: number; fetcher?: typeof fetch }
): Promise<{ rows: TrendRow[]; activeChains: string[] }> {
  const fetcher = opts.fetcher ?? fetch;
  const boosts = await fetchDexTrendingCatalog(fetcher);
  const filtered =
    opts.chain === "all"
      ? boosts
      : boosts.filter((b) => normalizeTrendChainId(b.chainId) === opts.chain);
  if (filtered.length === 0) return { rows: [], activeChains: [] };

  const metas = await fetchDexTokenMetas(
    filtered.map((b) => b.tokenAddress),
    fetcher
  );

  const communities = await prisma.community.findMany({
    where: {
      OR: filtered.map((b) => ({
        chainId: b.chainId,
        contractAddress: normalizeContract(b.tokenAddress)
      }))
    },
    include: { _count: { select: { members: true } } }
  });
  const byMint = new Map(
    communities
      .filter((c) => c.chainId && c.contractAddress)
      .map((c) => [mintKey(c.chainId!, c.contractAddress!), c])
  );

  const packed = filtered.map((boost) => {
    const key = mintKey(boost.chainId, boost.tokenAddress);
    const meta = metas.get(key) ?? metas.get(`${boost.chainId}:${normalizeContract(boost.tokenAddress)}`);
    const community = byMint.get(key);
    const ticker =
      (community?.ticker || meta?.symbol || boost.tokenAddress.slice(0, 6)).toUpperCase();
    const name = community?.name || meta?.name || ticker;
    return {
      boost,
      name,
      ticker,
      imageUrl: community?.imageUrl || meta?.imageUrl || null,
      communityId: community?.id ?? null,
      memberCount: community?._count.members ?? 0,
      marketCapUsd: meta?.marketCapUsd ?? null,
      volume24hUsd: typeof meta?.volume24hUsd === "number" ? meta.volume24hUsd : null,
      liquidityUsd: typeof meta?.liquidityUsd === "number" ? meta.liquidityUsd : null,
      priceChange24h: meta?.priceChange24h ?? null,
      pairCreatedAt: meta?.pairCreatedAt ?? null
    };
  });

  const rows = rankDexBoosts(packed, opts.limit);
  const activeChains = [
    ...new Set(rows.map((r) => normalizeTrendChainId(r.chainId)).filter(Boolean))
  ].sort((a, b) => a.localeCompare(b));
  return { rows, activeChains };
}

export async function getTrendingCommunities(
  prisma: TrendPrisma,
  opts: {
    window?: unknown;
    chain?: unknown;
    limit?: unknown;
    source?: unknown;
    now?: Date;
    fetcher?: typeof fetch;
  } = {}
): Promise<{
  rows: TrendRow[];
  activeChains: string[];
  source: TrendSource;
  communityEligibleCount: number;
  switchMin: number;
}> {
  const window = parseTrendWindow(opts.window);
  const chain = parseTrendChain(opts.chain);
  const limit = Math.min(Math.max(Number(opts.limit) || 50, 1), 100);
  const mode = parseTrendSourceMode(opts.source);

  const allInputs = await loadCommunityTrendInputs(prisma, {
    window,
    chain: "all",
    now: opts.now
  });
  const eligibleAll = allInputs.filter(isEligible);
  const communityEligibleCount = eligibleAll.length;
  const communityActiveChains = [
    ...new Set(
      eligibleAll.map((c) => normalizeTrendChainId((c.chainId ?? "").trim())).filter(Boolean)
    )
  ].sort((a, b) => a.localeCompare(b));

  const useCommunity =
    mode === "community" ||
    (mode === "auto" && communityEligibleCount >= COMMUNITY_TREND_SWITCH_MIN);

  if (useCommunity) {
    const inputs =
      chain === "all"
        ? allInputs
        : allInputs.filter((c) => normalizeTrendChainId((c.chainId ?? "").trim()) === chain);
    return {
      rows: rankTrending(inputs, limit),
      activeChains: communityActiveChains,
      source: "community",
      communityEligibleCount,
      switchMin: COMMUNITY_TREND_SWITCH_MIN
    };
  }

  try {
    const dex = await loadDexBootstrapRows(prisma, {
      chain,
      limit,
      fetcher: opts.fetcher
    });
    if (dex.rows.length > 0) {
      return {
        ...dex,
        source: "dexscreener",
        communityEligibleCount,
        switchMin: COMMUNITY_TREND_SWITCH_MIN
      };
    }
  } catch {
    /* fall through to community rows */
  }

  // Dex unavailable or empty — show whatever community signal we have.
  const inputs =
    chain === "all"
      ? allInputs
      : allInputs.filter((c) => normalizeTrendChainId((c.chainId ?? "").trim()) === chain);
  return {
    rows: rankTrending(inputs, limit),
    activeChains: communityActiveChains,
    source: "community",
    communityEligibleCount,
    switchMin: COMMUNITY_TREND_SWITCH_MIN
  };
}
