"use client";

import { useEffect, useMemo, useState, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { API_BASE } from "../../../lib/config";
import { storeCommunity } from "../../../lib/community";
import {
  authHeaders,
  getStoredDisplayName,
  getStoredToken,
  getStoredWallet
} from "../../../lib/session";
import EmptyState from "../../EmptyState";
import ContractSearch from "../../ContractSearch";

type TrendWindow = "1h" | "6h" | "24h";
type TrendSource = "dexscreener" | "community";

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
};

type TrendingResponse = {
  window: TrendWindow;
  chain: string;
  source?: TrendSource;
  communityEligibleCount?: number;
  switchMin?: number;
  windows: TrendWindow[];
  chains: string[];
  activeChains?: string[];
  rows: TrendRow[];
};

const WINDOWS: TrendWindow[] = ["1h", "6h", "24h"];

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <span className="cl-rank cl-rank-gold">#1</span>;
  if (rank === 2) return <span className="cl-rank cl-rank-silver">#2</span>;
  if (rank === 3) return <span className="cl-rank cl-rank-bronze">#3</span>;
  return <span className="cl-rank">#{rank}</span>;
}

function formatVelocity(v: number) {
  if (v <= 0) return "—";
  if (v >= 0.95) return "↑↑";
  if (v >= 0.55) return "↑";
  if (v >= 0.25) return "→";
  return "↓";
}

export default function DiscoverPage() {
  const router = useRouter();
  const [rows, setRows] = useState<TrendRow[]>([]);
  const [activeChains, setActiveChains] = useState<string[]>([]);
  const [source, setSource] = useState<TrendSource>("dexscreener");
  const [eligibleCount, setEligibleCount] = useState(0);
  const [switchMin, setSwitchMin] = useState(8);
  const [chain, setChain] = useState("all");
  const [timeWindow, setTimeWindow] = useState<TrendWindow>("6h");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [joinStatus, setJoinStatus] = useState<string | null>(null);

  const dexMode = source === "dexscreener";

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      window: timeWindow,
      chain,
      limit: "50"
    });
    fetch(`${API_BASE}/communities/trending?${params}`)
      .then(async (r) => {
        if (!r.ok) throw new Error("Failed to load trending");
        return r.json() as Promise<TrendingResponse>;
      })
      .then((data) => {
        if (cancelled) return;
        setRows(Array.isArray(data.rows) ? data.rows : []);
        setActiveChains(Array.isArray(data.activeChains) ? data.activeChains : []);
        setSource(data.source === "community" ? "community" : "dexscreener");
        setEligibleCount(Number(data.communityEligibleCount) || 0);
        setSwitchMin(Number(data.switchMin) || 8);
      })
      .catch(() => {
        if (!cancelled) {
          setRows([]);
          setError("Could not load trending communities.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [chain, timeWindow]);

  const chainTabs = useMemo(() => {
    const set = new Set(activeChains);
    if (chain !== "all") set.add(chain);
    return ["all", ...[...set].sort((a, b) => a.localeCompare(b))];
  }, [activeChains, chain]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.ticker.toLowerCase().includes(q) ||
        r.contractAddress.toLowerCase().includes(q) ||
        r.chainId.toLowerCase().includes(q)
    );
  }, [rows, query]);

  const maxScore = useMemo(
    () => Math.max(1, ...filtered.map((r) => r.trendScore)),
    [filtered]
  );

  const openHub = (row: TrendRow) => {
    if (row.communityId) {
      storeCommunity({ id: row.communityId, ticker: row.ticker, name: row.name });
    }
    router.push(row.href);
  };

  const join = async (row: TrendRow, e?: MouseEvent) => {
    e?.stopPropagation();
    setJoinStatus(null);

    // Unbound Dex mint — open hub so user can create/join from the token page.
    if (!row.communityId) {
      openHub(row);
      return;
    }

    const wallet = getStoredWallet();
    const token = getStoredToken();
    if (!wallet || !token) {
      setJoinStatus("Connect a wallet and sign in first, then Join.");
      return;
    }
    setJoiningId(row.communityId);
    try {
      const res = await fetch(`${API_BASE}/communities/${row.communityId}/join`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ wallet, displayName: getStoredDisplayName() })
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setJoinStatus(body?.error || "Join failed.");
        return;
      }
      storeCommunity({ id: row.communityId, ticker: row.ticker, name: row.name });
      setJoinStatus(`Joined $${row.ticker}. Opening raid feed…`);
      window.location.href = "/app/feed";
    } catch {
      setJoinStatus("Join failed. Is the API running?");
    } finally {
      setJoiningId(null);
    }
  };

  return (
    <main className="container trend-page">
      <div className="trend-header">
        <div>
          <div className="kicker">Community heat</div>
          <h1>Trending communities</h1>
          <p className="muted trend-sub">
            {dexMode
              ? "Bootstrapped from DexScreener top trending coins until enough Shill Ops communities clear the heat gates."
              : "Ranked by new joins, raid activity, and X mentions — not price."}
          </p>
        </div>
        <ContractSearch variant="compact" />
      </div>

      <div className={`trend-source-banner${dexMode ? " trend-source-dex" : " trend-source-community"}`}>
        <strong>{dexMode ? "Source: DexScreener top" : "Source: Community framework"}</strong>
        <span className="muted">
          {dexMode
            ? `${eligibleCount}/${switchMin} gated communities — auto-switches when the threshold is met.`
            : "Live community joins, activity, and X mentions."}
        </span>
      </div>

      <div className="trend-controls">
        <div className="cl-sort-tabs trend-chain-tabs" role="tablist" aria-label="Chain">
          {chainTabs.map((id) => (
            <button
              key={id}
              type="button"
              className={`cl-tab${chain === id ? " active" : ""}`}
              onClick={() => setChain(id)}
            >
              {id === "all" ? "All" : id}
            </button>
          ))}
        </div>
        {!dexMode && (
          <div className="cl-sort-tabs trend-window-tabs" role="tablist" aria-label="Time window">
            {WINDOWS.map((w) => (
              <button
                key={w}
                type="button"
                className={`cl-tab${timeWindow === w ? " active" : ""}`}
                onClick={() => setTimeWindow(w)}
              >
                {w}
              </button>
            ))}
          </div>
        )}
        <input
          className="input discover-search trend-filter-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter ticker / CA…"
          aria-label="Filter trending rows"
        />
      </div>

      {joinStatus && <p className="trend-join-status muted">{joinStatus}</p>}
      {loading && <p className="cl-loading">Loading trending…</p>}
      {error && !loading && <p className="muted">{error}</p>}

      {!loading && !error && filtered.length === 0 && (
        <div className="card">
          <EmptyState
            icon="◇"
            title={dexMode ? "No DexScreener trending coins for this chain" : "No communities passed the trend gates"}
            description={
              query
                ? `Nothing matched “${query}” in this chain.`
                : "Try another chain, or paste a mint above to open its hub."
            }
            actionHref="/#find-mint"
            actionLabel="Find a mint →"
          />
        </div>
      )}

      {!loading && filtered.length > 0 && (
        <>
          <div className={`trend-table-head${dexMode ? " trend-table-head-dex" : ""}`} aria-hidden>
            <span>#</span>
            <span>Community</span>
            {dexMode ? (
              <>
                <span>Boosts</span>
                <span>Score</span>
              </>
            ) : (
              <>
                <span>Joins</span>
                <span>Activity</span>
                <span>X</span>
                <span>Vel</span>
                <span>Score</span>
              </>
            )}
            <span />
          </div>
          <div className="cl-list trend-list">
            {filtered.map((row) => (
              <div
                key={`${row.chainId}-${row.contractAddress}-${row.rank}`}
                className={`cl-row trend-row trend-row-clickable${dexMode ? " trend-row-dex" : ""}`}
                role="link"
                tabIndex={0}
                onClick={() => openHub(row)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openHub(row);
                  }
                }}
              >
                <div className="cl-row-rank">
                  <RankBadge rank={row.rank} />
                </div>
                <div className="cl-row-identity">
                  <div className="cl-row-top">
                    {row.imageUrl ? <img src={row.imageUrl} alt="" className="trend-avatar" /> : null}
                    <span className="cl-ticker">${row.ticker}</span>
                    <span className="cl-name">{row.name}</span>
                    <span className="trend-chain-badge">{row.chainId}</span>
                    {!row.communityId && <span className="trend-unbound-badge">New</span>}
                  </div>
                  <div className="cl-row-meta">
                    <span>{row.memberCount} members</span>
                    <span className="mono-small">
                      {row.contractAddress.slice(0, 6)}…{row.contractAddress.slice(-4)}
                    </span>
                  </div>
                  <div className="trend-mobile-metrics">
                    {dexMode ? (
                      <>
                        <span>
                          <strong>{row.boostAmount ?? 0}</strong> boosts
                        </span>
                        <span>
                          <strong>{row.trendScore}</strong> score
                        </span>
                      </>
                    ) : (
                      <>
                        <span>
                          <strong>{row.joinsDelta}</strong> joins
                        </span>
                        <span>
                          <strong>{row.activityCount}</strong> activity
                        </span>
                        <span>
                          <strong>{row.mentionCount}</strong> X
                        </span>
                        <span>
                          <strong>{formatVelocity(row.velocity)}</strong> vel
                        </span>
                        <span>
                          <strong>{row.trendScore}</strong> score
                        </span>
                      </>
                    )}
                  </div>
                </div>
                {dexMode ? (
                  <>
                    <div className="cl-row-metric trend-metric">
                      <div className="cl-metric-val">{row.boostAmount ?? 0}</div>
                      <div className="cl-metric-label">Boosts</div>
                    </div>
                    <div className="cl-row-metric trend-metric trend-score-metric">
                      <div className="cl-metric-val">{row.trendScore}</div>
                      <div className="cl-metric-label">Score</div>
                      <div className="cl-bar-track">
                        <div
                          className="cl-bar-fill"
                          style={{ width: `${Math.round((row.trendScore / maxScore) * 100)}%` }}
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="cl-row-metric trend-metric">
                      <div className="cl-metric-val">{row.joinsDelta}</div>
                      <div className="cl-metric-label">New joins</div>
                    </div>
                    <div className="cl-row-metric trend-metric">
                      <div className="cl-metric-val">{row.activityCount}</div>
                      <div className="cl-metric-label">Activity</div>
                    </div>
                    <div className="cl-row-metric trend-metric">
                      <div className="cl-metric-val">{row.mentionCount}</div>
                      <div className="cl-metric-label">X mentions</div>
                    </div>
                    <div className="cl-row-metric trend-metric">
                      <div className="cl-metric-val trend-velocity">{formatVelocity(row.velocity)}</div>
                      <div className="cl-metric-label">Velocity</div>
                    </div>
                    <div className="cl-row-metric trend-metric trend-score-metric">
                      <div className="cl-metric-val">{row.trendScore}</div>
                      <div className="cl-metric-label">Score</div>
                      <div className="cl-bar-track">
                        <div
                          className="cl-bar-fill"
                          style={{ width: `${Math.round((row.trendScore / maxScore) * 100)}%` }}
                        />
                      </div>
                    </div>
                  </>
                )}
                <div className="cl-row-actions" onClick={(e) => e.stopPropagation()}>
                  <Link className="btn secondary" href={row.href} onClick={(e) => e.stopPropagation()}>
                    Open
                  </Link>
                  <button
                    type="button"
                    className="btn cl-join-btn"
                    disabled={Boolean(row.communityId && joiningId === row.communityId)}
                    onClick={(e) => void join(row, e)}
                  >
                    {row.communityId
                      ? joiningId === row.communityId
                        ? "Joining…"
                        : "Join"
                      : "Open hub"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </main>
  );
}
