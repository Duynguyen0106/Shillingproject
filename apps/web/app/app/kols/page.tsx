"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { API_BASE } from "../../../lib/config";
import { filterKolDirectory, type KolDirectoryKind } from "../../../lib/kolFilters";
import EmptyState from "../../EmptyState";

type WeeklyKol = {
  id: string;
  handle: string;
  displayName?: string | null;
  bio?: string | null;
  profileImageUrl?: string | null;
  followers?: number | null;
  verified?: boolean;
  kind?: KolDirectoryKind | string | null;
  rank?: number | null;
  attentionScore?: number;
  posts7d?: number | null;
  weekKey?: string | null;
  xUrl: string;
};

type DirectoryResponse = {
  weekKey: string;
  updatedAt?: string | null;
  count: number;
  statsReady?: boolean;
  note?: string;
  kols: WeeklyKol[];
};

const FOLLOWER_CHIPS = [
  { value: 0, label: "Any" },
  { value: 10_000, label: "10k+" },
  { value: 50_000, label: "50k+" },
  { value: 100_000, label: "100k+" },
  { value: 500_000, label: "500k+" }
] as const;

function compact(value?: number | null): string {
  if (value == null) return "—";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(value);
}

function WeeklyKolsInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [data, setData] = useState<DirectoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const urlQuery = searchParams.get("q") || "";
  const [query, setQuery] = useState(urlQuery);
  const kindParam = searchParams.get("kind");
  const kind = kindParam === "person" || kindParam === "org" ? kindParam : "all";
  const minFollowers = Number(searchParams.get("minFollowers") || 0) || 0;
  const verifiedOnly = searchParams.get("verified") === "1";
  const activeThisWeek = searchParams.get("active") === "1";
  const minAttention = Number(searchParams.get("minAttention") || 0) || 0;

  const setFilter = useCallback(
    (patch: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (!value) params.delete(key);
        else params.set(key, value);
      }
      const qs = params.toString();
      router.replace(qs ? `/app/kols?${qs}` : "/app/kols", { scroll: false });
    },
    [router, searchParams]
  );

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

  useEffect(() => {
    setQuery(urlQuery);
  }, [urlQuery]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (query === urlQuery) return;
      setFilter({ q: query || null });
    }, 200);
    return () => window.clearTimeout(timer);
  }, [query, urlQuery, setFilter]);

  const statsReady = Boolean(data?.statsReady);
  const hasScores = (data?.kols ?? []).some((k) => (k.attentionScore ?? 0) > 0);
  const qualityReady =
    (data?.kols ?? []).some((k) => k.verified) || (data?.kols ?? []).some((k) => (k.posts7d ?? 0) > 0);
  const filtersActive =
    Boolean(query.trim()) ||
    kind !== "all" ||
    minFollowers > 0 ||
    verifiedOnly ||
    activeThisWeek ||
    minAttention > 0;

  const filtered = useMemo(
    () =>
      filterKolDirectory(data?.kols ?? [], {
        q: query,
        kind,
        minFollowers,
        verifiedOnly,
        activeThisWeek,
        minAttention: hasScores ? minAttention : 0,
        statsReady,
        qualityReady
      }),
    [data?.kols, query, kind, minFollowers, verifiedOnly, activeThisWeek, minAttention, hasScores, statsReady, qualityReady]
  );

  return (
    <main className="container">
      <header className="page-header">
        <div className="kicker">weekly directory</div>
        <h1>top 100 kols</h1>
        <p className="muted page-lead">
          Ranked each week by attention. Filter to the accounts that match your bar, then open a handle on X.
        </p>
      </header>

      <div className="row feed-toolbar">
        {data?.weekKey && <span className="badge paid">{data.weekKey}</span>}
        {typeof data?.count === "number" && (
          <span className="badge">
            {filtered.length} / {data.count} KOLs
          </span>
        )}
        <button className="btn secondary btn-compact" type="button" disabled={loading} onClick={() => void load()}>
          Refresh
        </button>
        <Link className="btn secondary btn-compact" href="/app/chat">
          Open room
        </Link>
      </div>

      <div className="kol-filter-panel">
        <input
          className="input discover-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search handle or name…"
          aria-label="Search KOLs"
        />

        <div className="screener-filter-group" role="group" aria-label="Account type">
          {(
            [
              ["all", "All"],
              ["person", "People"],
              ["org", "Orgs"]
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={`screener-chip${kind === value ? " active" : ""}`}
              onClick={() => setFilter({ kind: value === "all" ? null : value })}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="screener-filter-group" role="group" aria-label="Minimum followers">
          {FOLLOWER_CHIPS.map((chip) => (
            <button
              key={chip.value}
              type="button"
              className={`screener-chip${minFollowers === chip.value ? " active" : ""}`}
              onClick={() => setFilter({ minFollowers: chip.value ? String(chip.value) : null })}
            >
              {chip.label}
            </button>
          ))}
        </div>

        <div className="screener-filter-group" role="group" aria-label="Quality">
          <button
            type="button"
            className={`screener-chip${verifiedOnly ? " active" : ""}`}
            onClick={() => setFilter({ verified: verifiedOnly ? null : "1" })}
          >
            Verified
          </button>
          <button
            type="button"
            className={`screener-chip${activeThisWeek ? " active" : ""}`}
            onClick={() => setFilter({ active: activeThisWeek ? null : "1" })}
          >
            Active this week
          </button>
          {hasScores && (
            <button
              type="button"
              className={`screener-chip${minAttention > 0 ? " active" : ""}`}
              onClick={() => setFilter({ minAttention: minAttention > 0 ? null : "100" })}
            >
              Attention 100+
            </button>
          )}
          {filtersActive && (
            <button type="button" className="screener-chip" onClick={() => router.replace("/app/kols", { scroll: false })}>
              Clear
            </button>
          )}
        </div>

        {data && (!statsReady || !qualityReady) && (
          <p className="muted kol-filter-note">
            Profile stats are still loading, so follower, verified, and activity filters stay off until counts arrive.
          </p>
        )}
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
            description="No KOLs match — clear filters."
          />
        </div>
      )}

      <ol className="kol-directory-list">
        {filtered.map((kol) => {
          const rank = kol.rank ?? 0;
          return (
            <li key={kol.id} className="kol-directory-row">
              <span className="kol-directory-rank" aria-label={`Rank ${rank || "unranked"}`}>
                {rank ? `#${rank}` : "—"}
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
                  {kol.kind === "org" && <span className="badge">Org</span>}
                  {kol.displayName && <span className="muted">{kol.displayName}</span>}
                </div>
                {kol.bio && <p className="muted kol-directory-bio">{kol.bio}</p>}
                <div className="feed-callout-meta">
                  <span>
                    {kol.followers == null ? "Followers unavailable" : `${compact(kol.followers)} followers`}
                  </span>
                  {typeof kol.attentionScore === "number" && kol.attentionScore > 0 && (
                    <span>{compact(kol.attentionScore)} attention</span>
                  )}
                  {typeof kol.posts7d === "number" && kol.posts7d > 0 && <span>{kol.posts7d} posts this week</span>}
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
        <Link href="/app/chat">room</Link>
        <Link href="/app/leaderboard">legends</Link>
        <Link href="/app/discover">find</Link>
      </nav>
    </main>
  );
}

export default function WeeklyKolsPage() {
  return (
    <Suspense
      fallback={
        <main className="container">
          <p className="muted">Loading weekly Top 100…</p>
        </main>
      }
    >
      <WeeklyKolsInner />
    </Suspense>
  );
}
