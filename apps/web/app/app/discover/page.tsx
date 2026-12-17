"use client";

import { useState, useEffect, useMemo } from "react";
import { API_BASE } from "../../../lib/config";
import { storeCommunity } from "../../../lib/community";
import EmptyState from "../../EmptyState";
import Link from "next/link";

interface Community {
  id: string;
  name: string;
  ticker: string;
  description: string | null;
  chainId: string | null;
  contractAddress: string | null;
  dexUrl: string | null;
  rank?: number;
  shills24h?: number;
  memberCount?: number;
  totalPoints?: number;
  activeMissions24h?: number;
  focusRaidLive?: boolean;
  healthScore?: number;
}

function calcHealth(c: Community): number {
  const shillScore = Math.min((c.shills24h || 0) / 50, 1) * 40;
  const memberScore = Math.min((c.memberCount || 0) / 100, 1) * 20;
  const missionScore = Math.min((c.activeMissions24h || 0) / 5, 1) * 25;
  const pointScore = Math.min((c.totalPoints || 0) / 5000, 1) * 15;
  return Math.round(shillScore + memberScore + missionScore + pointScore);
}

function HealthBar({ score }: { score: number }) {
  const color = score >= 70 ? "var(--mint)" : score >= 40 ? "#e8e87a" : "var(--hot)";
  return (
    <div className="health-bar-wrap">
      <div className="health-bar-track">
        <div className="health-bar-fill" style={{ width: `${score}%`, background: color }} />
      </div>
      <span className="health-score" style={{ color }}>{score}</span>
    </div>
  );
}

export default function DiscoverPage() {
  const [communities, setCommunities] = useState<Community[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"shills" | "members" | "points" | "health">("shills");

  useEffect(() => {
    fetch(`${API_BASE}/communities/leaderboard?limit=50`)
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: Community[]) => {
        setCommunities(rows.map((c) => ({ ...c, healthScore: calcHealth(c) })));
      })
      .catch(() => null)
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    return communities
      .filter((c) => !q || c.name.toLowerCase().includes(q) || c.ticker.toLowerCase().includes(q) || (c.description || "").toLowerCase().includes(q))
      .sort((a, b) => {
        if (sort === "shills") return (b.shills24h || 0) - (a.shills24h || 0);
        if (sort === "members") return (b.memberCount || 0) - (a.memberCount || 0);
        if (sort === "points") return (b.totalPoints || 0) - (a.totalPoints || 0);
        if (sort === "health") return (b.healthScore || 0) - (a.healthScore || 0);
        return 0;
      });
  }, [communities, query, sort]);

  const join = (c: Community) => {
    storeCommunity({ id: c.id, ticker: c.ticker, name: c.name });
    window.location.href = "/app/feed";
  };

  return (
    <main className="container">
      <header className="page-header">
        <div className="kicker">join a mint</div>
        <h1>find</h1>
        <p className="muted page-lead">
          Browse communities to join. For live ranks and raid heat, open{" "}
          <Link href="/app/leaderboard">legends</Link>.
        </p>
      </header>

      <div className="discover-controls">
        <input
          className="input discover-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search ticker or name…"
        />
        <div className="discover-sort">
          {(["shills", "members", "points", "health"] as const).map((s) => (
            <button key={s} className={`btn secondary btn-compact ${sort === s ? "active" : ""}`} onClick={() => setSort(s)}>
              {s}
            </button>
          ))}
        </div>
      </div>

      {loading && <p className="muted">Loading communities…</p>}
      {!loading && filtered.length === 0 && (
        <EmptyState
          icon="find"
          title={query ? "No matches" : "No communities yet"}
          description={query
            ? `Nothing matched "${query}". Try another ticker or clear search.`
            : "Communities appear once coins are bound. Search by contract on the landing page."}
          actionHref="/"
          actionLabel="Search a contract →"
        />
      )}

      <div className="feed-stream">
        {filtered.map((c) => (
          <article key={c.id} className="feed-callout">
            <div className="feed-callout-top">
              <span className="callout-handle">${c.ticker}</span>
              <strong>{c.name}</strong>
              {c.focusRaidLive && <span className="badge high">Live raid</span>}
              <span className="callout-pnl flat">#{c.rank ?? "—"}</span>
            </div>
            {c.description && <p className="feed-callout-body muted">{c.description}</p>}
            <div className="feed-callout-meta">
              <span>{c.shills24h ?? 0} shills</span>
              <span>{c.memberCount ?? 0} raiders</span>
              <span>{(c.totalPoints ?? 0).toLocaleString()} pts</span>
            </div>
            <div className="discover-health">
              <span className="muted" style={{ fontSize: 12 }}>health</span>
              <HealthBar score={c.healthScore || 0} />
            </div>
            <div className="row">
              <button className="btn" type="button" onClick={() => join(c)}>Join raid</button>
              {c.dexUrl && (
                <a className="btn secondary" href={c.dexUrl} target="_blank" rel="noreferrer">Dex</a>
              )}
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
