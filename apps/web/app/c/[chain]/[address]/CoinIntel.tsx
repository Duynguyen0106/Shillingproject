"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { API_BASE } from "../../../../lib/config";
import { shortAddress } from "../../../../lib/session";

type Holder = {
  address: string;
  ownerAddress?: string | null;
  amount: number;
  uiAmount: number | null;
  pct: number | null;
  rank: number;
};

type Kol = {
  id: string;
  handle: string;
  displayName?: string | null;
  profileImageUrl?: string | null;
  followers?: number | null;
  verified?: boolean | null;
  bio?: string | null;
  postCount?: number;
  engagement?: number;
};

type Mention = {
  id: string;
  url: string;
  authorHandle: string;
  authorName?: string | null;
  authorFollowers?: number | null;
  text: string;
  postedAt: string;
  likeCount?: number | null;
  replyCount?: number | null;
  retweetCount?: number | null;
  heat?: number;
  live?: boolean;
};

type HoldingMember = {
  wallet: string;
  displayName?: string | null;
  xHandle?: string | null;
  holderMultiplier: number;
};

type IntelResponse = {
  chainId: string;
  address: string;
  communityId: string | null;
  ticker: string | null;
  bubbleMapUrl: string | null;
  holders: {
    holders: Holder[];
    source: string;
    pctBasis?: "supply" | "top_n";
    explorerUrl?: string | null;
    message?: string;
  };
  kols: Kol[];
  holdingMembers: HoldingMember[];
  mentions: Mention[];
  kolMentions: Mention[];
  provider: string;
};

function formatCompact(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toFixed(n >= 10 ? 0 : 2);
}

function timeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${Math.max(0, mins)}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

function HolderBubbles({ holders }: { holders: Holder[] }) {
  const sized = useMemo(() => {
    const max = Math.max(...holders.map((h) => h.pct ?? 0), 1);
    return holders.slice(0, 12).map((h) => ({
      ...h,
      size: 36 + ((h.pct ?? 0) / max) * 72
    }));
  }, [holders]);

  if (sized.length === 0) return null;

  return (
    <div className="holder-bubbles" aria-label="Top holder share bubbles">
      {sized.map((h) => (
        <div
          key={`${h.rank}-${h.address}`}
          className="holder-bubble"
          style={{ width: h.size, height: h.size }}
          title={`${shortAddress(h.address)} · ${h.pct?.toFixed(1) ?? "—"}%`}
        >
          <span className="holder-bubble-rank">#{h.rank}</span>
          <span className="holder-bubble-pct">{h.pct != null ? `${h.pct.toFixed(0)}%` : "—"}</span>
        </div>
      ))}
    </div>
  );
}

export default function CoinIntel({
  chain,
  address,
  ticker
}: {
  chain: string;
  address: string;
  ticker?: string | null;
}) {
  const [intel, setIntel] = useState<IntelResponse | null>(null);
  const [status, setStatus] = useState("Loading holders, KOLs & X mentions…");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setStatus("Loading holders, KOLs & X mentions…");
      try {
        const res = await fetch(
          `${API_BASE}/tokens/intel?chain=${encodeURIComponent(chain)}&address=${encodeURIComponent(address)}`
        );
        if (!res.ok) {
          if (!cancelled) setStatus("Could not load coin intel.");
          return;
        }
        const body = (await res.json()) as IntelResponse;
        if (!cancelled) {
          setIntel(body);
          setStatus("");
        }
      } catch {
        if (!cancelled) setStatus("Could not load coin intel.");
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [chain, address]);

  const holders = intel?.holders.holders ?? [];
  const kols = intel?.kols ?? [];
  const mentions = intel?.mentions ?? [];
  const kolMentions = intel?.kolMentions ?? [];
  const holdingMembers = intel?.holdingMembers ?? [];
  const explorerUrl = intel?.holders.explorerUrl;
  const pctLabel = intel?.holders.pctBasis === "supply" ? "% of supply" : "% of top list";

  return (
    <section className="coin-intel" aria-label="Coin intelligence">
      <div className="card coin-intel-card">
        <div className="row coin-intel-head">
          <h3>Top holders</h3>
          <div className="row coin-intel-links">
            {explorerUrl && (
              <a href={explorerUrl} target="_blank" rel="noreferrer">
                Explorer ↗
              </a>
            )}
            {intel?.bubbleMapUrl && (
              <a href={intel.bubbleMapUrl} target="_blank" rel="noreferrer">
                Bubblemaps ↗
              </a>
            )}
          </div>
        </div>
        <p className="muted">
          Ranked wallets for this mint
          {intel?.holders.source && intel.holders.source !== "none" ? ` · via ${intel.holders.source}` : ""}.
          {holders.length > 0 ? ` Columns show ${pctLabel}.` : ""}
        </p>
        {holders.length > 0 ? (
          <>
            <HolderBubbles holders={holders} />
            <div className="holder-table">
              {holders.slice(0, 10).map((h) => (
                <div key={`${h.rank}-${h.address}`} className="holder-row">
                  <span className="muted">#{h.rank}</span>
                  <code title={h.address}>{shortAddress(h.address)}</code>
                  <strong>{h.uiAmount != null ? formatCompact(h.uiAmount) : formatCompact(h.amount)}</strong>
                  <span className="muted">{h.pct != null ? `${h.pct.toFixed(1)}%` : "—"}</span>
                </div>
              ))}
            </div>
            {intel?.holders.message && <p className="muted">{intel.holders.message}</p>}
          </>
        ) : (
          <>
            {intel?.holders.message && <p className="muted">{intel.holders.message}</p>}
            {!intel?.holders.message && !status && (
              <p className="muted">No holder list for this chain yet — open the explorer link above.</p>
            )}
          </>
        )}
      </div>

      <div className="card coin-intel-card">
        <div className="row coin-intel-head">
          <h3>KOL watchlist</h3>
          {intel?.communityId && (
            <Link href="/app/feed">Open shill feed</Link>
          )}
        </div>
        {kols.length === 0 ? (
          <p className="muted">
            {intel?.communityId
              ? "No KOLs watched on this mint yet. CTO lead can add handles from the feed."
              : "Bind this contract to a ShillBuff community to watch KOLs on this mint."}
          </p>
        ) : (
          <div className="coin-kol-grid">
            {kols.map((kol) => (
              <a
                key={kol.id}
                className="coin-kol-card"
                href={`https://x.com/${kol.handle}`}
                target="_blank"
                rel="noreferrer"
              >
                {kol.profileImageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={kol.profileImageUrl} alt="" width={40} height={40} />
                ) : (
                  <span className="coin-kol-avatar" aria-hidden>
                    @{kol.handle.slice(0, 1)}
                  </span>
                )}
                <div>
                  <strong>
                    @{kol.handle}
                    {kol.verified ? " ✓" : ""}
                  </strong>
                  <div className="muted">
                    {formatCompact(kol.followers)} followers
                    {typeof kol.postCount === "number" ? ` · ${kol.postCount} posts` : ""}
                  </div>
                  {kol.bio && <p className="coin-kol-bio">{kol.bio.slice(0, 96)}</p>}
                </div>
              </a>
            ))}
          </div>
        )}

        {holdingMembers.length > 0 && (
          <>
            <h4 className="coin-intel-sub">KOL / member holders</h4>
            <p className="muted">Joined wallets with a holder multiplier on this mint (balance-tiered).</p>
            <div className="holder-table">
              {holdingMembers.map((m) => (
                <div key={m.wallet} className="holder-row">
                  <strong>{m.displayName || shortAddress(m.wallet)}</strong>
                  {m.xHandle ? (
                    <a href={`https://x.com/${m.xHandle}`} target="_blank" rel="noreferrer">
                      @{m.xHandle}
                    </a>
                  ) : (
                    <code>{shortAddress(m.wallet)}</code>
                  )}
                  <span className="badge ok">{m.holderMultiplier.toFixed(1)}×</span>
                </div>
              ))}
            </div>
          </>
        )}

        {kolMentions.length > 0 && (
          <>
            <h4 className="coin-intel-sub">KOL posts about this coin</h4>
            <div className="coin-mention-list">
              {kolMentions.slice(0, 6).map((post) => (
                <a key={post.id} className="coin-mention" href={post.url} target="_blank" rel="noreferrer">
                  <div className="row">
                    <strong>@{post.authorHandle}</strong>
                    <span className="muted">{timeAgo(post.postedAt)}</span>
                  </div>
                  <p>{post.text.slice(0, 160)}</p>
                </a>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="card coin-intel-card">
        <div className="row coin-intel-head">
          <h3>Recent X mentions</h3>
          <span className="muted">
            {ticker ? `$${ticker}` : "ticker"} · CA
            {intel?.provider && intel.provider !== "none" ? "" : " · set X feed key for live search"}
          </span>
        </div>
        {mentions.length === 0 ? (
          <p className="muted">
            {status ||
              (intel?.provider === "none"
                ? "No stored mentions yet. Configure TWITTERAPI_IO_KEY or X_BEARER_TOKEN to search live X posts."
                : "No recent mentions of this ticker or contract found.")}
          </p>
        ) : (
          <div className="coin-mention-list">
            {mentions.map((post) => (
              <a key={`${post.id}-${post.url}`} className="coin-mention" href={post.url} target="_blank" rel="noreferrer">
                <div className="row">
                  <strong>@{post.authorHandle}</strong>
                  {post.live && <span className="badge">live</span>}
                  <span className="muted">
                    {formatCompact(post.authorFollowers)} · {timeAgo(post.postedAt)}
                    {typeof post.heat === "number" ? ` · heat ${post.heat}` : ""}
                  </span>
                </div>
                <p>{post.text.slice(0, 180)}</p>
              </a>
            ))}
          </div>
        )}
      </div>
      {status && <p className="muted">{status}</p>}
    </section>
  );
}
