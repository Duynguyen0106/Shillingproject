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

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) return <span className="cl-rank cl-rank-gold">#1</span>;
  if (rank === 2) return <span className="cl-rank cl-rank-silver">#2</span>;
  if (rank === 3) return <span className="cl-rank cl-rank-bronze">#3</span>;
  return <span className="cl-rank">#{rank}</span>;
}

export default function DiscoverPage() {
  const router = useRouter();
  const [rows, setRows] = useState<TrendRow[]>([]);
  const [source, setSource] = useState<TrendSource>("dexscreener");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [joinStatus, setJoinStatus] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`${API_BASE}/communities/trending?window=6h&chain=all&limit=24`)
      .then(async (r) => {
        if (!r.ok) throw new Error("Failed to load trending");
        return r.json() as Promise<TrendingResponse>;
      })
      .then((data) => {
        if (cancelled) return;
        setRows(Array.isArray(data.rows) ? data.rows : []);
        setSource(data.source === "community" ? "community" : "dexscreener");
      })
      .catch(() => {
        if (!cancelled) {
          setRows([]);
          setError("Could not load suggested coins.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const suggestions = useMemo(() => rows.slice(0, 12), [rows]);

  const openHub = (row: TrendRow) => {
    if (row.communityId) {
      storeCommunity({ id: row.communityId, ticker: row.ticker, name: row.name });
    }
    router.push(row.href);
  };

  const join = async (row: TrendRow, e?: MouseEvent) => {
    e?.stopPropagation();
    setJoinStatus(null);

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
      setJoinStatus(`Joined $${row.ticker}. Opening community room…`);
      window.location.href = "/app/chat";
    } catch {
      setJoinStatus("Join failed. Is the API running?");
    } finally {
      setJoiningId(null);
    }
  };

  return (
    <main className="container find-page">
      <header className="page-header">
        <div className="kicker">find a coin</div>
        <h1>search & join</h1>
        <p className="muted page-lead">
          Search any coin by ticker, name, or contract. Join and open the room with coin info, chat, and shill.
        </p>
      </header>

      <section className="find-search-block" aria-label="Search coin">
        <ContractSearch variant="panel" preferJoin autoFocus />
      </section>

      {joinStatus && <p className="trend-join-status muted">{joinStatus}</p>}

      <section className="find-suggestions" aria-label="Suggested coins">
        <div className="find-suggestions-head">
          <h2>Suggested to join</h2>
          <p className="muted">
            {source === "dexscreener"
              ? "Hot coins from DexScreener — join when a community exists, or open the hub to start one."
              : "Communities heating up from joins and activity."}
          </p>
        </div>

        {loading && <p className="muted">Loading suggestions…</p>}
        {error && !loading && <p className="muted">{error}</p>}

        {!loading && !error && suggestions.length === 0 && (
          <EmptyState
            icon="find"
            title="No suggestions yet"
            description="Search a ticker or paste a contract above to find a community."
          />
        )}

        <div className="find-suggestion-list">
          {suggestions.map((row) => (
            <article
              key={`${row.chainId}-${row.contractAddress}-${row.rank}`}
              className="find-suggestion-card"
            >
              <div className="find-suggestion-top">
                <RankBadge rank={row.rank} />
                {row.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={row.imageUrl} alt="" className="trend-avatar" />
                ) : null}
                <div className="find-suggestion-meta">
                  <div className="find-suggestion-name">
                    <strong>${row.ticker}</strong>
                    <span className="muted">{row.name}</span>
                    <span className="trend-chain-badge">{row.chainId}</span>
                    {!row.communityId && <span className="trend-unbound-badge">New</span>}
                  </div>
                  <p className="muted find-suggestion-sub">
                    {row.memberCount} members · {row.contractAddress.slice(0, 6)}…
                    {row.contractAddress.slice(-4)}
                  </p>
                </div>
              </div>
              <div className="row find-suggestion-actions">
                <Link className="btn secondary" href={row.href}>
                  Open
                </Link>
                <button
                  type="button"
                  className="btn"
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
            </article>
          ))}
        </div>
      </section>

      <nav className="ops-links" aria-label="Related">
        <Link href="/app/chat">room</Link>
        <Link href="/app/feed">shill</Link>
        <Link href="/app/leaderboard">legends</Link>
      </nav>
    </main>
  );
}
