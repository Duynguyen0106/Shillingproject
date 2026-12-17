"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { API_BASE } from "../../../lib/config";
import EmptyState from "../../EmptyState";

type WeeklyKol = {
  id: string;
  handle: string;
  displayName?: string | null;
  bio?: string | null;
  profileImageUrl?: string | null;
  followers?: number | null;
  verified?: boolean;
  rank?: number | null;
  attentionScore?: number;
  weekKey?: string | null;
  xUrl: string;
};

type DirectoryResponse = {
  weekKey: string;
  updatedAt?: string | null;
  count: number;
  note?: string;
  kols: WeeklyKol[];
};

function compact(value?: number | null): string {
  if (value == null) return "—";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(value);
}

export default function WeeklyKolsPage() {
  const [data, setData] = useState<DirectoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/global-kols`, { cache: "no-store" });
      if (!res.ok) {
        setError("Could not load the weekly Top 100.");
        setData(null);
        return;
      }
      setData(await res.json());
    } catch {
      setError("Could not reach the API.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.replace(/^@/, "").toLowerCase().trim();
    const list = data?.kols ?? [];
    if (!q) return list;
    return list.filter(
      (k) =>
        k.handle.toLowerCase().includes(q) ||
        (k.displayName || "").toLowerCase().includes(q) ||
        (k.bio || "").toLowerCase().includes(q)
    );
  }, [data?.kols, query]);

  return (
    <main className="container">
      <header className="page-header">
        <div className="kicker">weekly directory</div>
        <h1>top 100 kols</h1>
        <p className="muted page-lead">
          Ranked each week by attention. In a joined Room, pick a Top 100 tweet and Raid this — the whole community stacks one thread.
        </p>
      </header>

      <div className="row feed-toolbar">
        {data?.weekKey && <span className="badge paid">{data.weekKey}</span>}
        {typeof data?.count === "number" && <span className="badge">{data.count} KOLs</span>}
        <button className="btn secondary btn-compact" type="button" disabled={loading} onClick={() => void load()}>
          Refresh
        </button>
        <Link className="btn secondary btn-compact" href="/app/chat">
          Open room
        </Link>
        <Link className="btn secondary btn-compact" href="/app/feed">
          Community campaigns
        </Link>
      </div>

      <div className="discover-controls" style={{ marginTop: 12 }}>
        <input
          className="input discover-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search handle or name…"
          aria-label="Search KOLs"
        />
      </div>

      {error && <p className="muted">{error}</p>}
      {loading && !data && <p className="muted">Loading weekly Top 100…</p>}

      {!loading && data && data.count === 0 && (
        <div className="card">
          <EmptyState
            icon="feed"
            title="Top 100 not seeded yet"
            description="The weekly directory is empty on this API. After deploy, the API seeds from top-crypto-kols.json on boot — hit Refresh in a minute."
          />
        </div>
      )}

      {!loading && data && data.count > 0 && filtered.length === 0 && (
        <div className="card">
          <EmptyState
            icon="feed"
            title="No KOLs match"
            description="Try another search, or clear the filter."
          />
        </div>
      )}

      <ol className="kol-directory-list">
        {filtered.map((kol, idx) => {
          const rank = kol.rank ?? idx + 1;
          return (
            <li key={kol.id} className="kol-directory-row">
              <span className="kol-directory-rank" aria-label={`Rank ${rank}`}>
                #{rank}
              </span>
              {kol.profileImageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={kol.profileImageUrl} alt="" className="kol-avatar" />
              ) : (
                <span className="kol-avatar fallback">@{kol.handle.slice(0, 1)}</span>
              )}
              <div className="kol-directory-meta">
                <div className="kol-directory-name">
                  <strong>@{kol.handle}</strong>
                  {kol.verified && <span className="badge ok">Verified</span>}
                  {kol.displayName && <span className="muted">{kol.displayName}</span>}
                </div>
                {kol.bio && <p className="muted kol-directory-bio">{kol.bio}</p>}
                <div className="feed-callout-meta">
                  <span>{compact(kol.followers)} followers</span>
                  {typeof kol.attentionScore === "number" && (
                    <span>{compact(kol.attentionScore)} attention</span>
                  )}
                </div>
              </div>
              <a className="btn" href={kol.xUrl} target="_blank" rel="noreferrer">
                Open on X
              </a>
            </li>
          );
        })}
      </ol>

      <nav className="ops-links" aria-label="Related">
        <Link href="/app/feed">campaigns</Link>
        <Link href="/app/leaderboard">legends</Link>
        <Link href="/app/discover">find</Link>
      </nav>
    </main>
  );
}
