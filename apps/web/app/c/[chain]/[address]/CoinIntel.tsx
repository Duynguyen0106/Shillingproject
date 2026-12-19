"use client";

import { useCallback, useEffect, useState } from "react";
import { API_BASE } from "../../../../lib/config";
import { answerBuffQuestion, buildBuffBrief, type BuffAskFacts } from "../../../../lib/buffAsk";
import { shortAddress } from "../../../../lib/session";

type Holder = {
  address: string;
  ownerAddress?: string | null;
  amount: number;
  uiAmount: number | null;
  pct: number | null;
  rank: number;
  tags?: string[];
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

type BuffAttention = {
  mentionCount: number;
  uniqueAuthors: number;
  kolMentionCount: number;
  kolAuthorCount: number;
  likes: number;
  replies: number;
  reposts: number;
  engagement: number;
  latestPostedAt: string | null;
};

type AuditCheck = {
  id: string;
  label: string;
  detail: string;
  tone: "pass" | "risk" | "unknown";
};

type TokenAudit = {
  source: string;
  buyTaxPct: number | null;
  sellTaxPct: number | null;
  riskCount: number;
  checks: AuditCheck[];
  message?: string;
};

type IntelResponse = {
  chainId: string;
  address: string;
  communityId: string | null;
  ticker: string | null;
  bubbleMapUrl: string | null;
  audit?: TokenAudit;
  holders: {
    holders: Holder[];
    source: string;
    pctBasis?: "supply" | "top_n";
    explorerUrl?: string | null;
    message?: string;
    totalHolders?: number | null;
  };
  kols: Kol[];
  holdingMembers: HoldingMember[];
  mentions: Mention[];
  kolMentions: Mention[];
  buff?: BuffAttention;
  provider: string;
  mentionSearch?: "ok" | "failed" | "none";
};

export type BuffSnapshot = {
  name?: string | null;
  ticker?: string | null;
  chain: string;
  address: string;
  priceUsd?: string | null;
  priceChange5m?: number | null;
  priceChange1h?: number | null;
  priceChange6h?: number | null;
  priceChange24h?: number | null;
  liquidityUsd?: number | null;
  volume5mUsd?: number | null;
  volume1hUsd?: number | null;
  volume6hUsd?: number | null;
  volume24hUsd?: number | null;
  buys1h?: number | null;
  sells1h?: number | null;
  buys24h?: number | null;
  sells24h?: number | null;
  pairCreatedAt?: number | null;
  trustLevel?: string | null;
  trustReason?: string | null;
};

const MENTIONS_VISIBLE = 8;

function formatHolderPct(pct: number | null | undefined): string {
  if (pct == null || Number.isNaN(pct)) return "—";
  if (pct > 0 && pct < 0.1) return "<0.1%";
  if (pct < 1) return `${pct.toFixed(2)}%`;
  return `${pct.toFixed(1)}%`;
}

function formatCompact(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  const trim1 = (value: number, suffix: string) => {
    const fixed = value.toFixed(1);
    return `${fixed.endsWith(".0") ? fixed.slice(0, -2) : fixed}${suffix}`;
  };
  if (n >= 1_000_000_000) return trim1(n / 1_000_000_000, "B");
  if (n >= 1_000_000) return trim1(n / 1_000_000, "M");
  if (n >= 1_000) return trim1(n / 1_000, "K");
  if (Number.isInteger(n) || Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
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

function formatUsd(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toFixed(n >= 10 ? 0 : 2)}`;
}

function formatPrice(price: string | null | undefined): string {
  if (!price) return "—";
  const n = Number(price);
  if (!Number.isFinite(n)) return price;
  if (n >= 1) return `$${n.toFixed(4)}`;
  if (n >= 0.0001) return `$${n.toFixed(6)}`;
  return `$${n.toExponential(2)}`;
}

function pairAge(createdAt?: number | null): string {
  if (!createdAt) return "—";
  const ms = Date.now() - createdAt;
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const hours = Math.floor(ms / 3_600_000);
  if (hours < 48) return `${Math.max(1, hours)}h`;
  return `${Math.floor(hours / 24)}d`;
}

function friendlyHoldersMessage(raw?: string, error?: string): string {
  const text = (raw || error || "").trim();
  if (!text) return "No holder list for this chain yet — open the explorer link above.";
  if (/429|rate.?limit/i.test(text)) {
    return "Holder list is rate-limited right now. Retry in a moment, or open Explorer.";
  }
  if (/^rpc\b/i.test(text) || /\brpc\b/i.test(text)) {
    return "Holder list unavailable right now. Retry, or open Explorer.";
  }
  return text;
}

function clipText(text: string, max = 160): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= max) return cleaned;
  return `${cleaned.slice(0, max - 1).trimEnd()}…`;
}

function MentionCard({ post, showLive }: { post: Mention; showLive?: boolean }) {
  const followers = post.authorFollowers;
  const likes = post.likeCount;
  const rts = post.retweetCount;
  const metaBits = [
    followers != null && followers > 0 ? `${formatCompact(followers)} followers` : null,
    timeAgo(post.postedAt),
    likes != null && likes > 0 ? `${formatCompact(likes)} likes` : null,
    rts != null && rts > 0 ? `${formatCompact(rts)} rts` : null
  ].filter(Boolean);

  return (
    <a
      className="coin-mention"
      href={post.url}
      target="_blank"
      rel="noreferrer"
      aria-label={`@${post.authorHandle} on X, opens in a new tab`}
    >
      <div className="coin-mention-head">
        <strong className="coin-mention-handle">@{post.authorHandle}</strong>
        {showLive && post.live ? <span className="badge coin-mention-live">live</span> : null}
        <span className="muted coin-mention-meta">{metaBits.join(" · ")}</span>
        <span className="muted coin-mention-open" aria-hidden>
          Open ↗
        </span>
      </div>
      <p>{clipText(post.text)}</p>
    </a>
  );
}

export default function CoinIntel({
  chain,
  address,
  ticker,
  hasCommunity = false,
  snapshot
}: {
  chain: string;
  address: string;
  ticker?: string | null;
  /** When false, hide empty KOL watchlist (no community to attach watches to). */
  hasCommunity?: boolean;
  snapshot?: BuffSnapshot;
}) {
  const [intel, setIntel] = useState<IntelResponse | null>(null);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState("");
  const [showAllMentions, setShowAllMentions] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [holderTag, setHolderTag] = useState("All");

  const load = useCallback(async (signal?: { cancelled: boolean }) => {
    setStatus("loading");
    setError("");
    setShowAllMentions(false);
    setHolderTag("All");
    try {
      const params = new URLSearchParams({ chain, address });
      if (ticker) params.set("ticker", ticker);
      const res = await fetch(`${API_BASE}/tokens/intel?${params.toString()}`);
      if (signal?.cancelled) return;
      if (!res.ok) {
        setIntel(null);
        setError("Could not load coin intel.");
        setStatus("error");
        return;
      }
      const body = (await res.json()) as IntelResponse;
      if (signal?.cancelled) return;
      setIntel(body);
      setStatus("ready");
    } catch {
      if (signal?.cancelled) return;
      setIntel(null);
      setError("Could not load coin intel.");
      setStatus("error");
    }
  }, [chain, address, ticker]);

  useEffect(() => {
    const signal = { cancelled: false };
    void load(signal);
    return () => {
      signal.cancelled = true;
    };
  }, [load]);

  const rawHolders = intel?.holders.holders ?? [];
  const tagOrder = ["Pool", "Whale", "KOL", "Smart money", "Bundle", "Creator", "Insider", "Locker", "Burned", "Contract"];
  const holderTags = [
    "All",
    ...tagOrder.filter((tag) => rawHolders.some((holder) => holder.tags?.includes(tag))),
    ...new Set(rawHolders.flatMap((holder) => holder.tags ?? []).filter((tag) => !tagOrder.includes(tag)))
  ];
  const holdersNeedPct =
    rawHolders.length > 0 && rawHolders.every((h) => h.pct == null || h.pct === 0);
  const holderTotal = holdersNeedPct
    ? rawHolders.reduce((sum, h) => sum + (h.uiAmount ?? h.amount ?? 0), 0)
    : 0;
  const holders =
    holdersNeedPct && holderTotal > 0
      ? rawHolders.map((h) => ({
          ...h,
          pct: ((h.uiAmount ?? h.amount ?? 0) / holderTotal) * 100
        }))
      : rawHolders;
  const visibleHolders = holderTag === "All"
    ? holders
    : holders.filter((holder) => holder.tags?.includes(holderTag));
  const kols = intel?.kols ?? [];
  const kolMentions = intel?.kolMentions ?? [];
  const kolMentionUrls = new Set(kolMentions.map((p) => p.url));
  const mentions = (intel?.mentions ?? []).filter((p) => !kolMentionUrls.has(p.url));
  const holdingMembers = intel?.holdingMembers ?? [];
  const explorerUrl = intel?.holders.explorerUrl;
  const pctLabel =
    holdersNeedPct && holderTotal > 0
      ? "% of top list"
      : intel?.holders.pctBasis === "supply"
        ? "% of supply"
        : "% of top list";
  const topShare = holders.slice(0, 10).reduce((sum, h) => sum + (h.pct ?? 0), 0);
  const displayTicker = (intel?.ticker || ticker || "").replace(/^\$/, "");
  const visibleMentions = showAllMentions ? mentions : mentions.slice(0, MENTIONS_VISIBLE);
  const hasLive = mentions.some((p) => p.live);
  const loading = status === "loading";
  const searchFailed = intel?.mentionSearch === "failed";
  const searchOff = intel?.mentionSearch === "none" || intel?.provider === "none";
  const buff = intel?.buff;
  const searchLabel = searchFailed
    ? "Live X search unavailable"
    : searchOff
      ? "Live X search not configured"
      : intel?.mentionSearch === "ok"
        ? "Live X search on"
        : "X mention status unknown";
  const attentionValue = (value: number | null | undefined) =>
    loading ? "…" : error || !buff ? "—" : formatCompact(value ?? 0);
  const auditRisks = (intel?.audit?.checks ?? []).filter((item) => item.tone === "risk").map((item) => item.label);
  const facts: BuffAskFacts = {
    ticker: displayTicker || snapshot?.ticker,
    priceUsd: snapshot?.priceUsd,
    priceChange5m: snapshot?.priceChange5m,
    priceChange1h: snapshot?.priceChange1h,
    priceChange6h: snapshot?.priceChange6h,
    priceChange24h: snapshot?.priceChange24h,
    liquidityUsd: snapshot?.liquidityUsd,
    volume5mUsd: snapshot?.volume5mUsd,
    volume1hUsd: snapshot?.volume1hUsd,
    volume6hUsd: snapshot?.volume6hUsd,
    volume24hUsd: snapshot?.volume24hUsd,
    buys1h: snapshot?.buys1h,
    sells1h: snapshot?.sells1h,
    buys24h: snapshot?.buys24h,
    sells24h: snapshot?.sells24h,
    top10Pct: holders.length > 0 && topShare > 0 ? topShare : null,
    topHolderPct: holders[0]?.pct ?? null,
    topHolderLabel: holders[0] ? shortAddress(holders[0].ownerAddress || holders[0].address) : null,
    auditRisks,
    auditAvailable: intel?.audit?.source === "goplus",
    mentionCount: buff?.mentionCount ?? null,
    kolMentionCount: buff?.kolMentionCount ?? null,
    mentionSearch: intel?.mentionSearch ?? null
  };
  const brief = buildBuffBrief(facts);
  const ask = (text: string) => {
    const next = text.trim();
    if (!next) return;
    setQuestion(next);
    setAnswer(answerBuffQuestion(next, facts));
  };
  const changeLabel = (value: number | null | undefined) =>
    typeof value === "number" ? `${value > 0 ? "+" : ""}${value.toFixed(2)}%` : "—";

  return (
    <section className="coin-intel" aria-label="Buff AI">
      <div className="card coin-intel-card buff-ai-card">
        <div className="row coin-intel-head">
          <h3>Buff AI</h3>
          <button type="button" className="btn secondary btn-compact" onClick={() => void load()}>
            Refresh
          </button>
        </div>
        <p className="muted">{searchLabel}. Ask about price, holders, the coin audit, or stored X mentions.</p>
        <div className="buff-insight">
          <strong>{brief.headline}</strong>
          <p>{brief.summary}</p>
        </div>
        <div className="buff-ai-grid">
          <div className="buff-ai-stat">
            <span className="muted">Price</span>
            <strong>{formatPrice(snapshot?.priceUsd)}</strong>
          </div>
          <div className="buff-ai-stat">
            <span className="muted">24h</span>
            <strong>
              {typeof snapshot?.priceChange24h === "number"
                ? `${snapshot.priceChange24h > 0 ? "+" : ""}${snapshot.priceChange24h.toFixed(2)}%`
                : "—"}
            </strong>
          </div>
          <div className="buff-ai-stat">
            <span className="muted">Liquidity</span>
            <strong>{formatUsd(snapshot?.liquidityUsd)}</strong>
          </div>
          <div className="buff-ai-stat">
            <span className="muted">Vol 24h</span>
            <strong>{formatUsd(snapshot?.volume24hUsd)}</strong>
          </div>
          <div className="buff-ai-stat">
            <span className="muted">Buys / sells</span>
            <strong>
              {formatCompact(snapshot?.buys24h)} / {formatCompact(snapshot?.sells24h)}
            </strong>
          </div>
          <div className="buff-ai-stat">
            <span className="muted">Pair age</span>
            <strong>{pairAge(snapshot?.pairCreatedAt)}</strong>
          </div>
          <div className="buff-ai-stat">
            <span className="muted">X mentions</span>
            <strong>{attentionValue(buff?.mentionCount)}</strong>
          </div>
          <div className="buff-ai-stat">
            <span className="muted">Authors</span>
            <strong>{attentionValue(buff?.uniqueAuthors)}</strong>
          </div>
          <div className="buff-ai-stat">
            <span className="muted">KOL mentions</span>
            <strong>{attentionValue(buff?.kolMentionCount)}</strong>
          </div>
          <div className="buff-ai-stat">
            <span className="muted">KOLs posting</span>
            <strong>{attentionValue(buff?.kolAuthorCount)}</strong>
          </div>
          <div className="buff-ai-stat">
            <span className="muted">Engagement</span>
            <strong>{attentionValue(buff?.engagement)}</strong>
          </div>
          <div className="buff-ai-stat">
            <span className="muted">Latest mention</span>
            <strong>{buff?.latestPostedAt ? timeAgo(buff.latestPostedAt) : "—"}</strong>
          </div>
          <div className="buff-ai-stat">
            <span className="muted">{holders.length > 0 ? `Top ${Math.min(10, holders.length)} holders` : "Top holders"}</span>
            <strong>{holders.length > 0 && topShare > 0 ? `${topShare.toFixed(0)}%` : "—"}</strong>
          </div>
          <div className="buff-ai-stat">
            <span className="muted">Audit risks</span>
            <strong>{loading ? "…" : intel?.audit?.source === "goplus" ? String(intel.audit.riskCount) : "—"}</strong>
          </div>
        </div>
        <p className="muted buff-ai-meta">
          ${displayTicker || snapshot?.ticker || "mint"} · {snapshot?.chain || chain}
          {buff?.latestPostedAt ? ` · last stored mention ${timeAgo(buff.latestPostedAt)} ago` : ""}
        </p>
        {searchFailed && (
          <p className="muted">
            Live X search is unavailable, so these counts use posts already stored in ShillBuff. This is not proof that nobody posted about it.
          </p>
        )}

        <div className="buff-flow-block">
          <h4>Buying and price action</h4>
          <p className="muted">
            Last hour {formatCompact(snapshot?.buys1h)} buys / {formatCompact(snapshot?.sells1h)} sells
            {typeof snapshot?.volume1hUsd === "number" ? ` · volume ${formatUsd(snapshot.volume1hUsd)}` : ""}.
            These are transaction counts, not dollar net flow.
          </p>
          <div className="buff-window-row">
            <div><span className="muted">5m</span><strong>{changeLabel(snapshot?.priceChange5m)}</strong></div>
            <div><span className="muted">1h</span><strong>{changeLabel(snapshot?.priceChange1h)}</strong></div>
            <div><span className="muted">6h</span><strong>{changeLabel(snapshot?.priceChange6h)}</strong></div>
            <div><span className="muted">24h</span><strong>{changeLabel(snapshot?.priceChange24h)}</strong></div>
          </div>
        </div>

        {holders.length > 0 && (
          <div className="buff-flow-block">
            <h4>Key wallets</h4>
            <p className="muted">
              Top 10 listed holders hold {topShare > 0 ? `${topShare.toFixed(1)}%` : "—"}.
              Buy history and unrealized PnL are not on file.
            </p>
            <div className="buff-wallet-list">
              {holders.slice(0, 3).map((holder) => (
                <div key={`${holder.rank}-${holder.address}`} className="buff-wallet">
                  <span>#{holder.rank} {shortAddress(holder.ownerAddress || holder.address)}</span>
                  <strong>{formatHolderPct(holder.pct)}</strong>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="buff-audit-block">
          <div className="row coin-intel-head">
            <h4>Coin audit</h4>
            <span className="muted">{intel?.audit?.source === "goplus" ? "GoPlus" : ""}</span>
          </div>
          {loading && <p className="muted">Checking contract security…</p>}
          {!loading && (!intel?.audit || intel.audit.source === "none") && (
            <p className="muted">{intel?.audit?.message || "Coin audit is unavailable right now."}</p>
          )}
          {!loading && intel?.audit && intel.audit.source !== "none" && (
            <>
              <div className="buff-tax-row">
                <div>
                  <span className="muted">Buy tax</span>
                  <strong>{intel.audit.buyTaxPct == null ? "—" : `${intel.audit.buyTaxPct}%`}</strong>
                </div>
                <div>
                  <span className="muted">Sell tax</span>
                  <strong>{intel.audit.sellTaxPct == null ? "—" : `${intel.audit.sellTaxPct}%`}</strong>
                </div>
              </div>
              <ul className="buff-audit-list">
                {intel.audit.checks.map((item) => (
                  <li key={item.id} className={`buff-audit-item ${item.tone}`}>
                    <strong>{item.label}</strong>
                    <span className="muted">{item.detail}</span>
                  </li>
                ))}
              </ul>
              <p className="muted buff-audit-note">Risk checks come from GoPlus and are for reference only.</p>
            </>
          )}
        </div>

        <div className="buff-ask-block">
          <h4>Ask Buff AI</h4>
          <div className="buff-question-list">
            {brief.questions.map((item) => (
              <button key={item} type="button" className="buff-question" onClick={() => ask(item)}>
                {item}
              </button>
            ))}
          </div>
          <form
            className="buff-ask-form"
            onSubmit={(event) => {
              event.preventDefault();
              ask(question);
            }}
          >
            <input
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Ask Buff AI"
              aria-label="Ask Buff AI"
            />
            <button type="submit" className="btn">Ask</button>
          </form>
          {answer && <p className="buff-answer">{answer}</p>}
          <p className="muted buff-audit-note">Answers use the facts on this page only. They are for reference, not investment advice.</p>
        </div>
      </div>

      <div className="card coin-intel-card">
        <div className="row coin-intel-head">
          <h3>
            Top holders
            {typeof intel?.holders.totalHolders === "number" ? ` (${formatCompact(intel.holders.totalHolders)})` : ""}
          </h3>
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
          Tags mark pool, whale, KOL, smart money, and bundle wallets when those labels are available.
          {holders.length > 0 ? ` ${pctLabel}.` : ""}
          {holders.length > 0 && topShare > 0 ? ` Top ${Math.min(10, holders.length)} ≈ ${topShare.toFixed(0)}%.` : ""}
        </p>
        {holders.length > 0 ? (
          <>
            {holderTags.length > 1 && (
              <div className="holder-tag-filters" role="group" aria-label="Filter holders by tag">
                {holderTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className={`holder-tag-filter ${holderTag === tag ? "active" : ""}`}
                    aria-pressed={holderTag === tag}
                    onClick={() => setHolderTag(tag)}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            )}
            <div className="holder-table">
              {(holderTag === "All" ? visibleHolders.slice(0, 10) : visibleHolders.slice(0, 20)).map((h) => (
                <div key={`${h.rank}-${h.address}`} className="holder-row">
                  <span className="muted">#{h.rank}</span>
                  <div className="holder-identity">
                    <code title={h.address}>{shortAddress(h.address)}</code>
                    {h.tags && h.tags.length > 0 && (
                      <span className="holder-tags">
                        {h.tags.map((tag) => (
                          <span key={tag} className="holder-tag">{tag}</span>
                        ))}
                      </span>
                    )}
                  </div>
                  <strong>{h.uiAmount != null ? formatCompact(h.uiAmount) : formatCompact(h.amount)}</strong>
                  <span className="muted">{formatHolderPct(h.pct)}</span>
                </div>
              ))}
            </div>
            {visibleHolders.length === 0 && (
              <p className="muted">No listed holders have the {holderTag} tag.</p>
            )}
            {intel?.holders.message && <p className="muted coin-holders-note">{intel.holders.message}</p>}
          </>
        ) : (
          <div className="coin-holders-empty">
            {loading ? (
              <p className="muted">Loading holders…</p>
            ) : (
              <>
                <p className="muted">
                  {friendlyHoldersMessage(intel?.holders.message, error)}
                </p>
                {(error || intel?.holders.message) && (
                  <button type="button" className="btn secondary btn-compact" onClick={() => void load()}>
                    Retry
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {(hasCommunity || intel?.communityId || kols.length > 0 || holdingMembers.length > 0) && (
        <div className="card coin-intel-card">
          <div className="row coin-intel-head">
            <h3>KOL watchlist</h3>
          </div>
          {kols.length === 0 ? (
            <p className="muted">
              {loading
                ? "Loading KOLs…"
                : "No KOLs watched on this mint yet. CTO lead can add handles from the feed."}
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
                      {typeof kol.engagement === "number" && kol.engagement > 0
                        ? ` · heat ${formatCompact(kol.engagement)}`
                        : ""}
                    </div>
                    {kol.bio && <p className="coin-kol-bio">{kol.bio.slice(0, 96)}</p>}
                  </div>
                </a>
              ))}
            </div>
          )}

          {holdingMembers.length > 0 && (
            <>
              <h4 className="coin-intel-sub">Member holders</h4>
              <p className="muted">Joined wallets with a holder multiplier on this mint.</p>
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

        </div>
      )}

      {kolMentions.length > 0 && (
        <div className="card coin-intel-card">
          <div className="row coin-intel-head">
            <h3>KOL posts about this coin</h3>
            <span className="muted">
              showing {Math.min(6, kolMentions.length)} of {buff?.kolMentionCount ?? kolMentions.length}
            </span>
          </div>
          <div className="coin-mention-list">
            {kolMentions.slice(0, 6).map((post) => (
              <MentionCard key={post.id} post={post} />
            ))}
          </div>
        </div>
      )}

      {/* Mentions: full card when there is signal or search failed; quiet line when the search ran empty. */}
      {loading || error || mentions.length > 0 || searchFailed ? (
        <div className="card coin-intel-card coin-mentions-card">
          <div className="row coin-intel-head">
            <h3>Recent X mentions</h3>
            <span className="muted coin-mentions-scope">
              {displayTicker ? `$${displayTicker}` : "this mint"}
              {typeof buff?.mentionCount === "number"
                ? ` · ${buff.mentionCount} stored`
                : ""}
            </span>
          </div>

          {loading && (
            <div className="coin-mention-list coin-mention-skeleton" aria-busy="true" aria-live="polite">
              {[0, 1, 2].map((i) => (
                <div key={i} className="coin-mention coin-mention-placeholder">
                  <div className="coin-mention-skel-line short" />
                  <div className="coin-mention-skel-line" />
                  <div className="coin-mention-skel-line mid" />
                </div>
              ))}
            </div>
          )}

          {!loading && error && (
            <div className="coin-mentions-empty">
              <p className="muted">{error}</p>
              <button type="button" className="btn secondary btn-compact" onClick={() => void load()}>
                Retry
              </button>
            </div>
          )}

          {!loading && !error && mentions.length === 0 && searchFailed && kolMentions.length === 0 && (
            <div className="coin-mentions-empty">
              <p className="muted">
                Live X search is unavailable, and no stored mentions are on file for this coin. This is not proof that nobody posted about it.
              </p>
              <button type="button" className="btn secondary btn-compact" onClick={() => void load()}>
                Retry
              </button>
            </div>
          )}

          {!loading && !error && mentions.length === 0 && kolMentions.length > 0 && (
            <p className="muted coin-mentions-blurb">Other mentions will show here when stored. KOL posts are listed above.</p>
          )}

          {!loading && !error && mentions.length > 0 && (
            <>
              <p className="muted coin-mentions-blurb">Tap a row to open on X.</p>
              <div className="coin-mention-list">
                {visibleMentions.map((post) => (
                  <MentionCard key={`${post.id}-${post.url}`} post={post} showLive={hasLive} />
                ))}
              </div>
              {mentions.length > MENTIONS_VISIBLE && (
                <div className="coin-mentions-more">
                  <button
                    type="button"
                    className="btn secondary btn-compact"
                    onClick={() => setShowAllMentions((v) => !v)}
                  >
                    {showAllMentions ? "Show fewer" : `Show all ${mentions.length} mentions`}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="card coin-intel-card coin-mentions-quiet">
          <p className="muted coin-intel-quiet">
            No recent X mentions of {displayTicker ? `$${displayTicker}` : "this mint"} yet.
            {searchOff ? " Live X search isn’t configured on this server." : ""}
          </p>
        </div>
      )}
    </section>
  );
}
