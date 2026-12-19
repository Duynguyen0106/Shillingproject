"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { needsRoomName } from "../../JoinNameCard";
import { API_BASE } from "../../../lib/config";
import { roomEnterHref, storeCommunity } from "../../../lib/community";
import {
  authHeaders,
  getStoredDisplayName,
  getStoredToken,
  getStoredWallet
} from "../../../lib/session";

type BoardTab = "trending" | "legends";
type SortKey = "shills" | "members" | "points" | "missions";
type TrendWindow = "1h" | "6h" | "24h";
type TrendSource = "dexscreener" | "community";

type CommunityRow = {
  rank: number;
  id: string;
  name: string;
  ticker: string;
  description?: string;
  chainId?: string | null;
  contractAddress?: string | null;
  dexUrl?: string;
  memberCount: number;
  missionCount: number;
  activeMissions24h: number;
  shillCount: number;
  shills24h: number;
  totalPoints: number;
  focusRaidLive: boolean;
  createdAt: string;
};

type TrendRow = {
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
  source?: TrendSource;
  boostAmount?: number | null;
  marketCapUsd?: number | null;
  volume24hUsd?: number | null;
  liquidityUsd?: number | null;
  priceChange24h?: number | null;
  pairCreatedAt?: number | null;
};

type LeaderboardEvent = {
  type: "shill" | "proof" | "focus" | "join" | "tick";
  communityId: string;
  ticker: string;
  shills24h: number;
  memberCount: number;
  activeMissions24h: number;
  totalPoints: number;
  focusRaidLive: boolean;
  actor?: { wallet: string; displayName: string | null } | null;
  pointsAwarded?: number;
};

type ActivityItem = {
  id: string;
  type: LeaderboardEvent["type"];
  communityId: string;
  ticker: string;
  actor?: string | null;
  pointsAwarded?: number;
  ts: number;
};

const SORT_OPTIONS: { key: SortKey; label: string; desc: string }[] = [
  { key: "shills", label: "Hottest", desc: "Shills in 24h" },
  { key: "members", label: "Biggest", desc: "Most members" },
  { key: "points", label: "Most earned", desc: "Total points" },
  { key: "missions", label: "Most active", desc: "Missions 48h" }
];

const TREND_WINDOWS: TrendWindow[] = ["1h", "6h", "24h"];

/** Always expose major Dex chains so filters aren't Solana-only when boosts skew. */
const TREND_CHAIN_TABS = [
  "all",
  "solana",
  "ethereum",
  "bsc",
  "base",
  "arbitrum",
  "polygon",
  "avalanche",
  "optimism"
] as const;

const TREND_PAGE_LIMIT = 100;

const EVENT_ICONS: Record<LeaderboardEvent["type"], string> = {
  shill: "SHL",
  proof: "PRF",
  focus: "FOC",
  join: "IN",
  tick: "TIK"
};

const EVENT_LABELS: Record<LeaderboardEvent["type"], (e: ActivityItem) => string> = {
  shill: (e) => `${e.actor || "Someone"} shilled $${e.ticker}`,
  proof: (e) =>
    `${e.actor || "Someone"} proved a $${e.ticker} shill${e.pointsAwarded ? ` (+${e.pointsAwarded} pts)` : ""}`,
  focus: (e) => `Focus raid called in $${e.ticker}`,
  join: (e) => `${e.actor || "Someone"} joined $${e.ticker}`,
  tick: (e) => `$${e.ticker} tick`
};

function timeAgo(ts: number) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  return `${Math.floor(s / 60)}m ago`;
}

function formatUsdCompact(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n) || n <= 0) return "—";
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

function formatPctChange(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  let body: string;
  if (abs >= 10_000) body = `${Math.round(abs / 1000)}K%`;
  else if (abs >= 1000) body = `${(abs / 1000).toFixed(1)}K%`;
  else if (abs >= 100) body = `${Math.round(abs)}%`;
  else body = `${abs.toFixed(abs >= 10 ? 0 : 1)}%`;
  return `${n >= 0 ? "▲" : "▼"}${body}`;
}

function formatPairAge(pairCreatedAt: number | null | undefined): string {
  if (!pairCreatedAt || !Number.isFinite(pairCreatedAt)) return "";
  const ms = Date.now() - pairCreatedAt;
  if (ms < 0) return "";
  const minutes = ms / 60_000;
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))}m`;
  const hours = minutes / 60;
  if (hours < 24) return `${Math.round(hours)}h`;
  const days = hours / 24;
  if (days < 30) return `${Math.round(days)}d`;
  const months = days / 30;
  if (months < 12) return `${Math.round(months)}mo`;
  return `${Math.round(months / 12)}y`;
}

function ActivityTicker({ items }: { items: ActivityItem[] }) {
  const [, forceRender] = useState(0);
  useEffect(() => {
    const iv = setInterval(() => forceRender((n) => n + 1), 5_000);
    return () => clearInterval(iv);
  }, []);
  if (items.length === 0) return null;
  return (
    <div className="cl-activity-ticker">
      <div className="cl-activity-label">Live activity</div>
      <div className="cl-activity-list">
        {items.slice(0, 12).map((item) => (
          <div key={item.id} className={`cl-activity-item cl-activity-${item.type}`}>
            <span className="cl-activity-icon">{EVENT_ICONS[item.type]}</span>
            <span className="cl-activity-text">{EVENT_LABELS[item.type](item)}</span>
            <span className="cl-activity-time">{timeAgo(item.ts)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function LiveDot({ active }: { active: boolean }) {
  return (
    <span
      className={`cl-live-dot${active ? " cl-live-dot-on" : ""}`}
      title={active ? "Live" : "Connecting…"}
    />
  );
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <span className="cl-rank cl-rank-gold">#1</span>;
  if (rank === 2) return <span className="cl-rank cl-rank-silver">#2</span>;
  if (rank === 3) return <span className="cl-rank cl-rank-bronze">#3</span>;
  return <span className="cl-rank">#{rank}</span>;
}

function ActivityBar({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div className="cl-bar-track">
      <div className="cl-bar-fill" style={{ width: `${Math.max(pct, 2)}%` }} />
    </div>
  );
}

function parseTab(raw: string | null): BoardTab {
  return raw === "legends" ? "legends" : "trending";
}

function CommunityBoardInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab = parseTab(searchParams.get("tab"));

  const [rows, setRows] = useState<CommunityRow[]>([]);
  const [sort, setSort] = useState<SortKey>("shills");
  const [loadingLegends, setLoadingLegends] = useState(true);
  const [connected, setConnected] = useState(false);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [flashIds, setFlashIds] = useState<Set<string>>(new Set());
  const [joined, setJoined] = useState<string | null>(null);

  const [trendRows, setTrendRows] = useState<TrendRow[]>([]);
  const [trendWindow, setTrendWindow] = useState<TrendWindow>("6h");
  const [trendChain, setTrendChain] = useState("all");
  const [trendChains, setTrendChains] = useState<string[]>([...TREND_CHAIN_TABS]);
  const [trendSource, setTrendSource] = useState<TrendSource>("dexscreener");
  const [loadingTrend, setLoadingTrend] = useState(true);
  const [trendError, setTrendError] = useState<string | null>(null);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [joinStatus, setJoinStatus] = useState<string | null>(null);

  const actIdCounter = useRef(0);
  const sseRef = useRef<EventSource | null>(null);
  const trendReq = useRef(0);
  const trendRowsRef = useRef<TrendRow[]>([]);
  const trendFilterRef = useRef({ window: "6h" as TrendWindow, chain: "all" });

  const setTab = useCallback(
    (next: BoardTab) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next === "trending") params.delete("tab");
      else params.set("tab", next);
      const qs = params.toString();
      router.replace(qs ? `/app/leaderboard?${qs}` : "/app/leaderboard", { scroll: false });
    },
    [router, searchParams]
  );

  const loadFull = useCallback(async (s: SortKey) => {
    setLoadingLegends(true);
    try {
      const res = await fetch(`${API_BASE}/communities/leaderboard?sort=${s}&limit=20`);
      if (res.ok) setRows(await res.json());
    } catch {
      /* ignore */
    }
    setLoadingLegends(false);
  }, []);

  const loadTrend = useCallback(async (trendWin: TrendWindow, chain: string, attempt = 0) => {
    const reqId = ++trendReq.current;
    const sameFilter =
      trendFilterRef.current.window === trendWin && trendFilterRef.current.chain === chain;
    trendFilterRef.current = { window: trendWin, chain };
    setLoadingTrend(true);
    if (attempt === 0) setTrendError(null);
    let retrying = false;
    try {
      // Home is the Dex catalog — pin source=dexscreener so community ranks stay on Legends.
      const res = await fetch(
        `${API_BASE}/communities/trending?window=${trendWin}&chain=${encodeURIComponent(chain)}&limit=${TREND_PAGE_LIMIT}&source=dexscreener`,
        { cache: "no-store" }
      );
      if (!res.ok) throw new Error("Failed to load trending");
      const data = (await res.json()) as {
        source?: TrendSource;
        chains?: string[];
        activeChains?: string[];
        rows?: TrendRow[];
      };
      if (reqId !== trendReq.current) return;
      const nextRows = Array.isArray(data.rows) ? data.rows : [];
      const keepPrevious =
        nextRows.length === 0 && sameFilter && trendRowsRef.current.length > 0;
      if ((nextRows.length === 0 || (data.source === "community" && keepPrevious)) && attempt < 2) {
        retrying = true;
        globalThis.setTimeout(() => {
          if (reqId === trendReq.current) void loadTrend(trendWin, chain, attempt + 1);
        }, 1200);
        return;
      }
      if (keepPrevious) {
        setTrendError("Trending feed hiccuped — showing the last list.");
        return;
      }
      trendRowsRef.current = nextRows;
      setTrendRows(nextRows);
      setTrendSource(data.source === "community" ? "community" : "dexscreener");
      const live = (data.activeChains || []).filter((c) => c && c !== "all");
      const extras = live.filter((c) => !(TREND_CHAIN_TABS as readonly string[]).includes(c));
      setTrendChains([...TREND_CHAIN_TABS, ...extras.sort((a, b) => a.localeCompare(b))]);
    } catch {
      if (reqId !== trendReq.current) return;
      if (attempt < 2) {
        retrying = true;
        globalThis.setTimeout(() => {
          if (reqId === trendReq.current) void loadTrend(trendWin, chain, attempt + 1);
        }, 1200);
        return;
      }
      if (!(sameFilter && trendRowsRef.current.length > 0)) {
        trendRowsRef.current = [];
        setTrendRows([]);
      }
      setTrendError("Could not load trending coins.");
    } finally {
      if (reqId === trendReq.current && !retrying) setLoadingTrend(false);
    }
  }, []);

  const applyEvent = useCallback((evt: LeaderboardEvent) => {
    setRows((prev) =>
      prev.map((r) =>
        r.id !== evt.communityId
          ? r
          : {
              ...r,
              shills24h: evt.shills24h,
              memberCount: evt.memberCount,
              activeMissions24h: evt.activeMissions24h,
              totalPoints: evt.totalPoints,
              focusRaidLive: evt.focusRaidLive
            }
      )
    );
    setFlashIds((prev) => {
      const next = new Set(prev);
      next.add(evt.communityId);
      return next;
    });
    setTimeout(() => {
      setFlashIds((prev) => {
        const next = new Set(prev);
        next.delete(evt.communityId);
        return next;
      });
    }, 1200);
    if (evt.type !== "tick") {
      const item: ActivityItem = {
        id: `${Date.now()}-${actIdCounter.current++}`,
        type: evt.type,
        communityId: evt.communityId,
        ticker: evt.ticker,
        actor:
          evt.actor?.displayName ||
          (evt.actor?.wallet ? `${evt.actor.wallet.slice(0, 6)}…` : null),
        pointsAwarded: evt.pointsAwarded,
        ts: Date.now()
      };
      setActivity((prev) => [item, ...prev].slice(0, 30));
    }
  }, []);

  const connectSSE = useCallback(() => {
    if (sseRef.current) {
      sseRef.current.close();
      sseRef.current = null;
    }
    const es = new EventSource(`${API_BASE}/communities/leaderboard/live`);
    sseRef.current = es;
    es.addEventListener("hello", () => setConnected(true));
    es.addEventListener("lb", (e) => {
      try {
        applyEvent(JSON.parse((e as MessageEvent).data));
      } catch {
        /* ignore */
      }
    });
    es.onerror = () => {
      setConnected(false);
      es.close();
      setTimeout(() => connectSSE(), 3_000);
    };
    return () => {
      es.close();
      sseRef.current = null;
    };
  }, [applyEvent]);

  useEffect(() => {
    void loadFull(sort);
  }, [sort, loadFull]);

  useEffect(() => {
    void loadTrend(trendWindow, trendChain);
  }, [trendWindow, trendChain, loadTrend]);

  useEffect(() => {
    if (tab !== "legends") return;
    const cleanup = connectSSE();
    return cleanup;
  }, [tab, connectSSE]);

  const sortedRows = useMemo(
    () =>
      [...rows]
        .sort((a, b) => {
          const val = (r: CommunityRow) =>
            sort === "members"
              ? r.memberCount
              : sort === "points"
                ? r.totalPoints
                : sort === "missions"
                  ? r.activeMissions24h
                  : r.shills24h;
          return val(b) - val(a) || b.shillCount - a.shillCount;
        })
        .map((r, i) => ({ ...r, rank: i + 1 })),
    [rows, sort]
  );

  const maxVal = sortedRows.reduce((m, r) => {
    const v =
      sort === "members"
        ? r.memberCount
        : sort === "points"
          ? r.totalPoints
          : sort === "missions"
            ? r.activeMissions24h
            : r.shills24h;
    return Math.max(m, v);
  }, 1);

  const activeCommunity =
    typeof window !== "undefined" ? localStorage.getItem("shillops.communityId") : null;
  const totalShills24h = rows.reduce((s, r) => s + r.shills24h, 0);
  const liveRaids = rows.filter((r) => r.focusRaidLive).length;
  const isDex = trendSource === "dexscreener";

  async function joinCommunity(input: {
    communityId: string;
    ticker: string;
    name: string;
    chainId?: string | null;
    contractAddress?: string | null;
  }) {
    const wallet = getStoredWallet();
    const token = getStoredToken();
    if (!wallet || !token) {
      setJoinStatus("Connect a wallet and sign in first, then Join.");
      return;
    }
    if (needsRoomName()) {
      setJoinStatus("Choose a room name on the coin hub, then join.");
      if (input.chainId && input.contractAddress) {
        router.push(`/c/${input.chainId}/${input.contractAddress}`);
      }
      return;
    }
    setJoiningId(input.communityId);
    setJoinStatus(null);
    try {
      const res = await fetch(`${API_BASE}/communities/${input.communityId}/join`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ wallet, displayName: getStoredDisplayName() })
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setJoinStatus(body?.error || "Join failed.");
        return;
      }
      storeCommunity({
        id: input.communityId,
        ticker: input.ticker,
        name: input.name,
        chainId: input.chainId,
        contractAddress: input.contractAddress
      });
      setJoined(input.communityId);
      setJoinStatus(`Joined $${input.ticker}. Opening community room…`);
      window.setTimeout(() => {
        window.location.href = `/app/chat?enter=1&c=${encodeURIComponent(input.communityId)}`;
      }, 350);
    } catch {
      setJoinStatus("Join failed. Is the API running?");
    } finally {
      setJoiningId(null);
    }
  }

  function mintKey(row: TrendRow) {
    return `${row.chainId}:${row.contractAddress}`.toLowerCase();
  }

  /** Fallback when join needs a wallet — open mint hub to connect. */
  function openTrendHub(row: TrendRow) {
    router.push(row.href);
  }

  /** Create/bind community for this mint, then open the room (needs wallet). */
  async function startTrendCommunity(row: TrendRow) {
    const wallet = getStoredWallet();
    if (!wallet || !getStoredToken()) {
      setJoinStatus("Connect a wallet to join — opening mint hub…");
      openTrendHub(row);
      return;
    }
    if (needsRoomName()) {
      setJoinStatus("Choose a room name on the coin hub, then join.");
      openTrendHub(row);
      return;
    }
    const key = mintKey(row);
    setJoiningId(key);
    setJoinStatus(`Starting $${row.ticker} community…`);
    try {
      const res = await fetch(`${API_BASE}/communities/from-token`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          chainId: row.chainId,
          contractAddress: row.contractAddress,
          wallet,
          displayName: getStoredDisplayName()
        })
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setJoinStatus(body?.error || "Could not start community. Open the hub and try again.");
        return;
      }
      const body = (await res.json()) as {
        created?: boolean;
        community: {
          id: string;
          name: string;
          ticker: string;
          chainId: string;
          contractAddress: string;
          dexUrl?: string;
        };
      };
      storeCommunity({
        id: body.community.id,
        name: body.community.name,
        ticker: body.community.ticker,
        chainId: body.community.chainId,
        contractAddress: body.community.contractAddress,
        dexUrl: body.community.dexUrl
      });
      setJoined(body.community.id);
      setJoinStatus(
        body.created
          ? `Created $${body.community.ticker}. Opening room…`
          : `Joined $${body.community.ticker}. Opening room…`
      );
      // Refresh row so Hub/Start flip to Room/Join after bind.
      void loadTrend(trendWindow, trendChain);
      window.setTimeout(() => {
        window.location.href = `/app/chat?enter=1&c=${encodeURIComponent(body.community.id)}`;
      }, 350);
    } catch {
      setJoinStatus("Could not start community. Is the API running?");
    } finally {
      setJoiningId(null);
    }
  }

  async function joinTrend(row: TrendRow, e?: MouseEvent) {
    e?.stopPropagation();
    if (!getStoredWallet() || !getStoredToken()) {
      setJoinStatus("Connect a wallet to join — opening the coin hub.");
      openTrendHub(row);
      return;
    }
    if (needsRoomName()) {
      setJoinStatus("Choose a room name on the coin hub, then join.");
      openTrendHub(row);
      return;
    }
    if (!row.communityId) {
      await startTrendCommunity(row);
      return;
    }
    await joinCommunity({
      communityId: row.communityId,
      ticker: row.ticker,
      name: row.name,
      chainId: row.chainId,
      contractAddress: row.contractAddress
    });
  }

  return (
    <main className={`container board-page${tab === "trending" ? " board-page-screener" : ""}`}>
      {tab === "legends" ? (
        <div className="cl-header">
          <div>
            <div className="kicker">home</div>
            <h1 className="cl-h1">
              legends
              <LiveDot active={connected} />
            </h1>
            <p className="muted cl-sub">Live raid ranks across communities. Join a mint, then hang in the room.</p>
          </div>
          <div className="cl-stats-strip">
            <div className="cl-stat">
              <span className="cl-stat-num">{rows.length}</span>
              <span className="cl-stat-label">Communities</span>
            </div>
            <div className="cl-stat">
              <span className="cl-stat-num">
                {rows.reduce((s, r) => s + r.memberCount, 0).toLocaleString()}
              </span>
              <span className="cl-stat-label">Raiders</span>
            </div>
            <div className="cl-stat">
              <span className="cl-stat-num cl-stat-orange">{totalShills24h.toLocaleString()}</span>
              <span className="cl-stat-label">Shills today</span>
            </div>
            <div className="cl-stat">
              <span className={`cl-stat-num${liveRaids > 0 ? " cl-stat-red" : ""}`}>{liveRaids}</span>
              <span className="cl-stat-label">Live raids</span>
            </div>
            <div className="cl-stat">
              <span
                className={`cl-stat-num cl-stat-live ${connected ? "cl-connected" : "cl-disconnected"}`}
              >
                {connected ? "LIVE" : "…"}
              </span>
              <span className="cl-stat-label">Updates</span>
            </div>
          </div>
        </div>
      ) : null}

      <div className="screener-tabs" role="tablist" aria-label="Board mode">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "trending"}
          className={`screener-tab${tab === "trending" ? " active" : ""}`}
          onClick={() => setTab("trending")}
        >
          Trending {tab === "trending" ? trendWindow.toUpperCase() : ""}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "legends"}
          className={`screener-tab${tab === "legends" ? " active" : ""}`}
          onClick={() => setTab("legends")}
        >
          Legends
        </button>
      </div>

      {joinStatus && <p className="trend-join-status muted">{joinStatus}</p>}

      {tab === "trending" && (
        <section aria-label="Trending coins" className="screener-section">
          <div className="screener-filters" role="group" aria-label="Filters">
            <div className="screener-filter-group" role="group" aria-label="Trend window">
              {TREND_WINDOWS.map((w) => (
                <button
                  key={w}
                  type="button"
                  className={`screener-chip${trendWindow === w ? " active" : ""}`}
                  onClick={() => setTrendWindow(w)}
                >
                  {w.toUpperCase()}
                </button>
              ))}
            </div>
            <div className="screener-filter-group screener-chains" role="group" aria-label="Chain filter">
              {trendChains.map((chain) => (
                <button
                  key={chain}
                  type="button"
                  className={`screener-chip${trendChain === chain ? " active" : ""}`}
                  onClick={() => setTrendChain(chain)}
                >
                  {chain === "all" ? "All chains" : chain}
                </button>
              ))}
            </div>
          </div>

          {loadingTrend && trendRows.length === 0 ? (
            <div className="cl-loading">Loading trending…</div>
          ) : trendError && trendRows.length === 0 ? (
            <div className="card">
              <p className="muted">{trendError}</p>
              <button
                type="button"
                className="btn secondary btn-compact"
                onClick={() => void loadTrend(trendWindow, trendChain)}
              >
                Retry
              </button>
            </div>
          ) : trendRows.length === 0 ? (
            <div className="card">
              <p>
                No trending coins yet. Paste a contract in the top search, or try again shortly.
              </p>
              <button
                type="button"
                className="btn secondary btn-compact"
                onClick={() => void loadTrend(trendWindow, trendChain)}
              >
                Retry
              </button>
            </div>
          ) : (
            <>
              {trendError ? (
                <p className="muted trend-reloading" role="status">
                  {trendError}{" "}
                  <button
                    type="button"
                    className="btn secondary btn-compact"
                    onClick={() => void loadTrend(trendWindow, trendChain)}
                  >
                    Retry
                  </button>
                </p>
              ) : null}
              {loadingTrend ? (
                <div className="cl-loading trend-reloading" aria-live="polite">
                  Updating {trendWindow}…
                </div>
              ) : null}
              <div
                className={`trend-table-head${isDex ? " trend-table-head-dex" : ""}`}
                aria-hidden
              >
                {isDex ? (
                  <>
                    <span>Coin</span>
                    <span>Mcap</span>
                    <span>Vol {trendWindow}</span>
                    <span>Liq</span>
                    <span>{trendWindow}</span>
                  </>
                ) : (
                  <>
                    <span>#</span>
                    <span>Coin</span>
                    <span>Score</span>
                    <span>Joins</span>
                    <span>Activity</span>
                    <span>Mentions</span>
                    <span>Velocity</span>
                  </>
                )}
              </div>
              <div className={`cl-list trend-list${isDex ? " screener-list" : ""}`}>
                {trendRows.map((row) => {
                  const age = formatPairAge(row.pairCreatedAt);
                  const chg = row.priceChange24h;
                  const chgUp = typeof chg === "number" ? chg >= 0 : null;
                  const busyKey = row.communityId || mintKey(row);
                  const busy = joiningId === busyKey;
                  const boost =
                    typeof row.boostAmount === "number" && row.boostAmount > 0
                      ? row.boostAmount
                      : null;
                  return (
                  <div
                    key={`${row.chainId}-${row.contractAddress}-${row.rank}`}
                    className={`cl-row trend-row trend-row-clickable${isDex ? " trend-row-dex screener-row" : ""}${busy ? " trend-row-busy" : ""}`}
                    role="button"
                    tabIndex={0}
                    aria-busy={busy}
                    aria-label={`Open $${row.ticker} hub`}
                    onClick={() => {
                      if (!busy) openTrendHub(row);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        if (!busy) openTrendHub(row);
                      }
                    }}
                  >
                    {!isDex ? (
                      <div className="cl-row-rank">
                        <RankBadge rank={row.rank} />
                      </div>
                    ) : null}
                    {isDex ? (
                      <>
                        <div className="screener-row-body">
                          <div className="screener-row-top">
                            <div className="screener-left">
                              <div className="screener-avatar-wrap">
                                {row.imageUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={row.imageUrl} alt="" className="screener-avatar" />
                                ) : (
                                  <div className="screener-avatar screener-avatar-fallback" aria-hidden>
                                    $
                                  </div>
                                )}
                                <span className="screener-chain" title={row.chainId}>
                                  {row.chainId.slice(0, 3)}
                                </span>
                              </div>
                              <div className="screener-id">
                                <div className="screener-symbol-line">
                                  <span className="screener-symbol">{row.ticker}</span>
                                  {boost != null ? (
                                    <span className="screener-boost" title="Dex boost">
                                      ⚡{boost >= 1000 ? `${Math.round(boost / 1000)}K` : boost}
                                    </span>
                                  ) : null}
                                  {busy ? <span className="trend-joining-badge">…</span> : null}
                                </div>
                                <div className="screener-name" title={row.name}>
                                  {row.name}
                                </div>
                                <button
                                  type="button"
                                  className="btn secondary btn-compact screener-join"
                                  disabled={busy}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    void joinTrend(row);
                                  }}
                                >
                                  {busy ? "Joining…" : row.communityId ? "Join" : "Start room"}
                                </button>
                              </div>
                            </div>
                            <div className="screener-right">
                              <div className="screener-right-top">
                                {age ? <span className="screener-age">{age}</span> : <span className="screener-age">—</span>}
                                <span
                                  className={`screener-chg${chgUp === true ? " up" : chgUp === false ? " down" : ""}`}
                                >
                                  {formatPctChange(chg)}
                                </span>
                                <span className="screener-mcap">{formatUsdCompact(row.marketCapUsd)}</span>
                              </div>
                              <div className="screener-right-bottom">
                                <span className="screener-pill">
                                  <em>LIQ</em> {formatUsdCompact(row.liquidityUsd)}
                                </span>
                                <span className="screener-pill">
                                  <em>VOL {trendWindow.toUpperCase()}</em>{" "}
                                  {formatUsdCompact(row.volume24hUsd)}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                        <div className="cl-row-metric trend-metric trend-dex-desk">
                          <div className="cl-metric-val trend-mcap">{formatUsdCompact(row.marketCapUsd)}</div>
                          <div className="cl-metric-label">mcap</div>
                        </div>
                        <div className="cl-row-metric trend-metric trend-dex-desk">
                          <div className="cl-metric-val">{formatUsdCompact(row.volume24hUsd)}</div>
                          <div className="cl-metric-label">vol {trendWindow}</div>
                        </div>
                        <div className="cl-row-metric trend-metric trend-dex-desk">
                          <div className="cl-metric-val">{formatUsdCompact(row.liquidityUsd)}</div>
                          <div className="cl-metric-label">liq</div>
                        </div>
                        <div className="cl-row-metric trend-metric trend-dex-desk">
                          <div
                            className={`cl-metric-val trend-chg${chgUp === true ? " up" : chgUp === false ? " down" : ""}`}
                          >
                            {formatPctChange(chg)}
                          </div>
                          <div className="cl-metric-label">{trendWindow}</div>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="cl-row-identity">
                          <div className="cl-row-top">
                            {row.imageUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={row.imageUrl} alt="" className="trend-avatar" />
                            ) : null}
                            <span className="cl-ticker">${row.ticker}</span>
                            <span className="cl-name">{row.name}</span>
                            <span className="trend-chain-badge">{row.chainId}</span>
                            {busy ? <span className="trend-joining-badge">Joining…</span> : null}
                          </div>
                          <div className="cl-row-meta">
                            <span>
                              {row.contractAddress.slice(0, 6)}…{row.contractAddress.slice(-4)}
                            </span>
                            <span>{row.memberCount.toLocaleString()} members</span>
                          </div>
                        </div>
                        <div className="cl-row-metric desktop-only">
                          <div className="cl-metric-val">{Math.round(row.trendScore)}</div>
                          <div className="cl-metric-label">score</div>
                        </div>
                        <div className="cl-row-metric desktop-only">
                          <div className="cl-metric-val">{row.joinsDelta}</div>
                          <div className="cl-metric-label">joins</div>
                        </div>
                        <div className="cl-row-metric desktop-only">
                          <div className="cl-metric-val">{row.activityCount}</div>
                          <div className="cl-metric-label">activity</div>
                        </div>
                        <div className="cl-row-metric desktop-only">
                          <div className="cl-metric-val">{row.mentionCount}</div>
                          <div className="cl-metric-label">mentions</div>
                        </div>
                        <div className="cl-row-metric desktop-only">
                          <div className="cl-metric-val trend-velocity">
                            {row.velocity > 0 ? `▲${row.velocity.toFixed(1)}` : "—"}
                          </div>
                          <div className="cl-metric-label">velocity</div>
                        </div>
                      </>
                    )}
                  </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}

      {tab === "legends" && (
        <section aria-label="Legends ranks">
          <ActivityTicker items={activity} />

          <div className="cl-sort-tabs">
            {SORT_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                className={`cl-tab${sort === opt.key ? " active" : ""}`}
                onClick={() => setSort(opt.key)}
              >
                {opt.label}
                <span className="cl-tab-desc">{opt.desc}</span>
              </button>
            ))}
          </div>

          {loadingLegends && sortedRows.length === 0 ? (
            <div className="cl-loading">Loading communities…</div>
          ) : sortedRows.length === 0 ? (
            <div className="card">
              <p>
                No communities yet. Paste a CA in the top search to open a mint hub and start one.
              </p>
            </div>
          ) : (
            <div className="cl-list">
              {sortedRows.map((row) => {
                const metricVal =
                  sort === "members"
                    ? row.memberCount
                    : sort === "points"
                      ? row.totalPoints
                      : sort === "missions"
                        ? row.activeMissions24h
                        : row.shills24h;
                const isCurrent = row.id === activeCommunity;
                const isJoined = row.id === joined;
                const isFlashing = flashIds.has(row.id);

                return (
                  <div
                    key={row.id}
                    className={[
                      "cl-row",
                      isCurrent ? "cl-row-current" : "",
                      isFlashing ? "cl-row-flash" : ""
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <div className="cl-row-rank">
                      <RankBadge rank={row.rank} />
                    </div>

                    <div className="cl-row-identity">
                      <div className="cl-row-top">
                        <span className="cl-ticker">${row.ticker}</span>
                        <span className="cl-name">{row.name}</span>
                        {row.focusRaidLive && <span className="cl-live-badge">LIVE RAID</span>}
                        {isCurrent && <span className="cl-current-badge">Your community</span>}
                      </div>
                      {row.description && <div className="cl-description">{row.description}</div>}
                      <div className="cl-row-meta">
                        <span>{row.memberCount.toLocaleString()} raiders</span>
                        <span>{row.activeMissions24h} missions</span>
                        <span className="cl-meta-shills">{row.shills24h} shills today</span>
                        <span>{row.totalPoints.toLocaleString()} pts</span>
                        {row.dexUrl && (
                          <a
                            href={row.dexUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="cl-dex-link"
                          >
                            DexScreener ↗
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="cl-row-metric">
                      <div className="cl-metric-val">{metricVal.toLocaleString()}</div>
                      <div className="cl-metric-label">
                        {sort === "members"
                          ? "members"
                          : sort === "points"
                            ? "total pts"
                            : sort === "missions"
                              ? "missions"
                              : "shills 24h"}
                      </div>
                      <ActivityBar value={metricVal} max={maxVal} />
                    </div>

                    <div className="cl-row-actions">
                      {isJoined || isCurrent ? (
                        <div className="cl-joined-actions">
                          <Link
                            href={roomEnterHref(row.id)}
                            className="btn cl-join-btn"
                            onClick={() =>
                              storeCommunity({
                                id: row.id,
                                ticker: row.ticker,
                                name: row.name,
                                chainId: row.chainId,
                                contractAddress: row.contractAddress
                              })
                            }
                          >
                            Open room
                          </Link>
                          <Link href={roomEnterHref(row.id)} className="btn secondary cl-missions-btn">
                            Room
                          </Link>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="btn cl-join-btn"
                          disabled={joiningId === row.id}
                          onClick={() =>
                            void joinCommunity({
                              communityId: row.id,
                              ticker: row.ticker,
                              name: row.name,
                              chainId: row.chainId,
                              contractAddress: row.contractAddress
                            })
                          }
                        >
                          {joiningId === row.id ? "Joining…" : "Join & raid"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <div className="cl-cta-box">
        <div className="cl-cta-icon">CA</div>
        <div>
          <div className="cl-cta-title">Looking for a specific mint?</div>
          <div className="cl-cta-sub">
            Use Paste CA in the top bar — then open the community room for that token.
          </div>
        </div>
      </div>
    </main>
  );
}

export default function CommunityBoardPage() {
  return (
    <Suspense
      fallback={
        <main className="container">
          <div className="cl-loading">Loading board…</div>
        </main>
      }
    >
      <CommunityBoardInner />
    </Suspense>
  );
}
