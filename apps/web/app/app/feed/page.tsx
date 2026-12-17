"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import ConnectWalletButton from "../../ConnectWalletButton";
import { API_BASE } from "../../../lib/config";
import { getStoredCommunityId } from "../../../lib/community";
import { LIVE_POST_EVENT, compactCount, type LiveFeedEvent, type LiveKol } from "../../../lib/liveFeed";
import { authHeaders, getStoredWallet, shortAddress } from "../../../lib/session";
import { copyText, FOCUS_EVENT, PROOF_EVENT, RAID_EVENT, clearFocus, runFocus, runShill, type FocusRaid } from "../../../lib/shillAction";
import { useConnectedWallet } from "../../../lib/useConnectedWallet";
import ProofPaste from "../../ProofPaste";
import RaidScoreboard from "../../RaidScoreboard";
import ShareOnX from "../../ShareOnX";
import EmptyState from "../../EmptyState";

type FeedPost = {
  id: string;
  kind: "KOL_POST" | "MENTION";
  url: string;
  authorHandle: string;
  authorName?: string | null;
  authorFollowers?: number;
  sharedByWallet?: string | null;
  text: string;
  likeCount?: number;
  replyCount?: number;
  retweetCount?: number;
  quoteCount?: number;
  viewCount?: number;
  heat?: number;
  postedAt: string;
  createdAt?: string;
  missionId?: string | null;
  mission?: { id: string; status: string; title: string } | null;
  kol?: LiveKol | null;
  shillCount?: number;
  raiderCount?: number;
  youShilled?: boolean;
  youShillCount?: number;
  youLastShilledAt?: string | null;
  youProved?: boolean;
  provedCount?: number;
  liveProvedCount?: number;
  liveProved?: Array<{ wallet: string; displayName?: string | null; you?: boolean }>;
  lastShilledAt?: string | null;
  liveRaiderCount?: number;
  liveRaiders?: Array<{ wallet: string; displayName?: string | null; at: string; you?: boolean }>;
  recentShills?: Array<{ wallet: string; displayName?: string | null; reshill?: boolean; at: string; you?: boolean }>;
  focused?: boolean;
};

type ShillHistoryItem = {
  id?: string;
  feedPostId: string;
  at: string;
  reshill: boolean;
  wallet: string;
  displayName?: string | null;
  you: boolean;
  post?: { id?: string; url?: string; authorHandle?: string; text?: string; kind?: string };
};

type KolWatch = {
  id: string;
  handle: string;
  displayName?: string | null;
  bio?: string | null;
  profileImageUrl?: string | null;
  followers?: number | null;
  following?: number | null;
  statusesCount?: number | null;
  verified?: boolean;
  lastFetchedAt?: string | null;
  _count?: { posts: number };
  stats?: { posts: number; heat: number; lastHeat: number; lastPostedAt?: string | null };
};

type FeedResponse = {
  provider: "twitterapi.io" | "x" | "none";
  ticker: string;
  contractAddress?: string | null;
  talkTrack?: string | null;
  shillCopy?: string;
  focus?: FocusRaid | null;
  you?: { isLead?: boolean; canSteerFocus?: boolean };
  kols: KolWatch[];
  posts: FeedPost[];
  shillHistory?: ShillHistoryItem[];
};

type CampaignProgress = {
  campaignId: string;
  communityId: string;
  feedPostId: string;
  targetUrl: string;
  trackUrl: string;
  shortCode: string;
  memberCount: number;
  uniqueClicks: number;
  percent: number;
  youClicked: boolean;
  createdAt: string;
  post: {
    id: string;
    url: string;
    authorHandle: string;
    text: string;
    kind: string;
  };
};

function timeAgo(value: string): string {
  const ms = Date.now() - new Date(value).getTime();
  if (ms < 60_000) return "just now";
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ago`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
  return `${Math.floor(ms / 86_400_000)}d ago`;
}

function compact(value?: number | null): string {
  return compactCount(value);
}

export default function RaidFeedPage() {
  const { connected, wallet } = useConnectedWallet();
  const [feed, setFeed] = useState<FeedResponse | null>(null);
  const [xVerified, setXVerified] = useState(false);
  const [handle, setHandle] = useState("");
  const [shareUrl, setShareUrl] = useState("");
  const [status, setStatus] = useState("");
  const [kind, setKind] = useState<"all" | "KOL_POST" | "MENTION">("all");
  const [kolFilter, setKolFilter] = useState("");
  const [kolQuery, setKolQuery] = useState("");
  const [minFollowers, setMinFollowers] = useState(0);
  const [minEngagement, setMinEngagement] = useState(0);
  const [sort, setSort] = useState<"new" | "hot">("new");
  const [busy, setBusy] = useState(false);
  const [freshIds, setFreshIds] = useState<string[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignProgress[]>([]);

  const markFresh = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    setFreshIds((current) => [...ids, ...current.filter((id) => !ids.includes(id))].slice(0, 20));
    window.setTimeout(() => {
      setFreshIds((current) => current.filter((id) => !ids.includes(id)));
    }, 12_000);
  }, []);

  const loadCampaigns = useCallback(async () => {
    const communityId = getStoredCommunityId();
    if (!communityId) {
      setCampaigns([]);
      return;
    }
    const res = await fetch(`${API_BASE}/communities/${communityId}/campaigns`, {
      cache: "no-store",
      headers: authHeaders()
    });
    if (!res.ok) {
      setCampaigns([]);
      return;
    }
    const body = await res.json().catch(() => ({ campaigns: [] }));
    setCampaigns(Array.isArray(body.campaigns) ? body.campaigns : []);
  }, []);

  const load = useCallback(async () => {
    const communityId = getStoredCommunityId();
    const params = new URLSearchParams();
    if (kind !== "all") params.set("kind", kind);
    if (kolFilter) params.set("handle", kolFilter);
    if (minFollowers) params.set("minFollowers", String(minFollowers));
    if (minEngagement) params.set("minEngagement", String(minEngagement));
    if (sort !== "new") params.set("sort", sort);
    const wallet = getStoredWallet();
    if (wallet) params.set("wallet", wallet);
    const qs = params.toString();
    const res = await fetch(`${API_BASE}/communities/${communityId}/feed${qs ? `?${qs}` : ""}`, {
      cache: "no-store",
      headers: authHeaders()
    });
    if (!res.ok) {
      setFeed(null);
      setStatus("Bind a mint first, then open the raid feed.");
      return;
    }
    setFeed(await res.json());
    setStatus("");
    await loadCampaigns();
  }, [kind, kolFilter, minFollowers, minEngagement, sort, wallet, loadCampaigns]);

  useEffect(() => {
    void load();
    // Load xVerified status for auto-score indication
    if (connected) {
      fetch(`${API_BASE}/me?communityId=${getStoredCommunityId()}`, { headers: authHeaders() })
        .then((r) => r.ok ? r.json() : null)
        .then((data) => { if (data?.xVerified) setXVerified(true); })
        .catch(() => undefined);
    } else {
      setXVerified(false);
    }
    const timer = window.setInterval(() => void load(), 8_000);
    window.addEventListener("shillops-community", load);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("shillops-community", load);
    };
  }, [load, connected]);

  useEffect(() => {
    const onLive = (message: Event) => {
      const event = (message as CustomEvent<LiveFeedEvent>).detail;
      if (!event?.post || event.communityId !== getStoredCommunityId()) return;
      setFeed((current) => {
        if (!current) return current;
        if (current.posts.some((post) => post.id === event.post.id)) return current;
        if (kolFilter && event.post.authorHandle !== kolFilter) return current;
        if (kind !== "all" && event.post.kind !== kind) return current;
        const post = { ...event.post, kol: event.kol, kind: event.post.kind === "MENTION" ? "MENTION" : "KOL_POST" } as FeedPost;
        return { ...current, posts: [post, ...current.posts].slice(0, 50) };
      });
      markFresh([event.post.id]);
    };
    window.addEventListener(LIVE_POST_EVENT, onLive);
    return () => window.removeEventListener(LIVE_POST_EVENT, onLive);
  }, [kolFilter, kind, markFresh]);

  useEffect(() => {
    const onRaid = (message: Event) => {
      const event = (message as CustomEvent<{
        communityId: string;
        postId: string;
        liveRaiderCount?: number;
        raiderCount?: number;
        raider?: { wallet: string; displayName: string | null };
        reshill?: boolean;
      }>).detail;
      if (!event?.postId || event.communityId !== getStoredCommunityId()) return;
      const mine = Boolean(wallet && event.raider?.wallet && event.raider.wallet.toLowerCase() === wallet.toLowerCase());
      setFeed((current) => {
        if (!current) return current;
        return {
          ...current,
          posts: current.posts.map((post) => {
            if (post.id !== event.postId) return post;
            const liveRaiders = [...(post.liveRaiders ?? [])];
            if (event.raider && !liveRaiders.some((row) => row.wallet === event.raider!.wallet)) {
              liveRaiders.unshift({ wallet: event.raider.wallet, displayName: event.raider.displayName, at: new Date().toISOString(), you: mine });
            }
            return {
              ...post,
              liveRaiderCount: event.liveRaiderCount ?? (post.liveRaiderCount ?? 0) + (mine || event.raider ? 1 : 0),
              raiderCount: event.raiderCount ?? post.raiderCount,
              youShilled: post.youShilled || mine,
              youShillCount: mine ? (post.youShillCount ?? 0) + 1 : post.youShillCount,
              liveRaiders: liveRaiders.slice(0, 6)
            };
          }),
          focus: current.focus && current.focus.postId === event.postId
            ? {
              ...current.focus,
              youShilled: current.focus.youShilled || mine,
              liveRaiderCount: event.liveRaiderCount ?? current.focus.liveRaiderCount,
              raiderCount: event.raiderCount ?? current.focus.raiderCount
            }
            : current.focus
        };
      });
    };
    window.addEventListener(RAID_EVENT, onRaid);
    return () => window.removeEventListener(RAID_EVENT, onRaid);
  }, [wallet]);

  useEffect(() => {
    const onFocus = (message: Event) => {
      const event = (message as CustomEvent<{ communityId?: string; focus?: FocusRaid | null }>).detail;
      if (event?.communityId && event.communityId !== getStoredCommunityId()) return;
      setFeed((current) => current ? {
        ...current,
        focus: event?.focus
          ? {
            ...event.focus,
            youShilled: Boolean(event.focus.youShilled || current.posts.find((post) => post.id === event.focus!.postId)?.youShilled),
            youProved: Boolean(event.focus.youProved || current.posts.find((post) => post.id === event.focus!.postId)?.youProved)
          }
          : null,
        posts: current.posts.map((post) => ({ ...post, focused: event?.focus?.postId === post.id }))
      } : current);
    };
    window.addEventListener(FOCUS_EVENT, onFocus);
    const onProof = (message: Event) => {
      const event = (message as CustomEvent<{ communityId?: string; postId?: string; provedCount?: number; liveProvedCount?: number; you?: boolean }>).detail;
      if (event?.communityId && event.communityId !== getStoredCommunityId()) return;
      if (!event?.postId) return;
      setFeed((current) => current ? {
        ...current,
        focus: current.focus && current.focus.postId === event.postId
          ? {
            ...current.focus,
            youProved: current.focus.youProved || Boolean(event.you),
            provedCount: event.provedCount ?? current.focus.provedCount,
            liveProvedCount: event.liveProvedCount ?? current.focus.liveProvedCount
          }
          : current.focus,
        posts: current.posts.map((post) => post.id === event.postId
          ? {
            ...post,
            youProved: post.youProved || Boolean(event.you),
            provedCount: event.provedCount ?? post.provedCount,
            liveProvedCount: event.liveProvedCount ?? post.liveProvedCount
          }
          : post)
      } : current);
    };
    window.addEventListener(PROOF_EVENT, onProof);
    return () => {
      window.removeEventListener(FOCUS_EVENT, onFocus);
      window.removeEventListener(PROOF_EVENT, onProof);
    };
  }, []);

  async function addKol() {
    if (!wallet) return;
    setBusy(true);
    const res = await fetch(`${API_BASE}/communities/${getStoredCommunityId()}/kols`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ wallet: getStoredWallet(), handle })
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setStatus(body.error || "Could not add bookmark.");
      return;
    }
    setHandle("");
    setStatus(`Bookmarked @${body.watch.handle} (filters only — live poll is the global top 100).`);
    await load();
  }

  async function sharePost() {
    if (!wallet) {
      setStatus("Connect a wallet to share a post.");
      return;
    }
    const url = shareUrl.trim();
    if (!url) {
      setStatus("Paste an X status URL like https://x.com/user/status/123");
      return;
    }
    setBusy(true);
    setStatus("Sharing post into the feed…");
    const res = await fetch(`${API_BASE}/communities/${getStoredCommunityId()}/feed/posts`, {
      method: "POST",
      headers: { ...authHeaders(), "content-type": "application/json" },
      body: JSON.stringify({ url })
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setStatus(body.error || "Could not share that post.");
      return;
    }
    setShareUrl("");
    const pct = typeof body.campaign?.percent === "number" ? body.campaign.percent : 0;
    setStatus(
      body.campaign
        ? `Campaign live for @${body.post?.authorHandle || "post"} — ${pct}% of members have clicked so far.`
        : `Shared @${body.post?.authorHandle || "post"} — ready to shill.`
    );
    await load();
  }

  async function openCampaign(campaign: CampaignProgress) {
    if (!connected) {
      setStatus("Connect a wallet so your click counts toward community %.");
      window.open(campaign.targetUrl, "_blank", "noopener,noreferrer");
      return;
    }
    setBusy(true);
    const res = await fetch(
      `${API_BASE}/communities/${getStoredCommunityId()}/campaigns/${campaign.campaignId}/click`,
      { method: "POST", headers: authHeaders() }
    );
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setStatus(body.error || "Could not record your click.");
      window.open(campaign.targetUrl, "_blank", "noopener,noreferrer");
      return;
    }
    const target = typeof body.targetUrl === "string" ? body.targetUrl : campaign.targetUrl;
    window.open(target, "_blank", "noopener,noreferrer");
    const pct = typeof body.percent === "number" ? body.percent : campaign.percent;
    setStatus(
      body.alreadyClicked
        ? `Already counted — community is at ${pct}%.`
        : `Click counted — community is at ${pct}%. Shill on X with the room.`
    );
    await loadCampaigns();
  }

  async function shill(post: FeedPost, reshill = false) {
    if (!wallet) {
      setStatus("Connect a wallet to claim the raid.");
      return;
    }
    if (post.youShilled && !reshill) {
      setStatus("You already shilled this post. Use Reshill if you want another reply.");
      return;
    }
    setBusy(true);
    const result = await runShill({ communityId: getStoredCommunityId(), postId: post.id, reshill });
    setBusy(false);
    if (!result.ok) {
      setStatus(result.error || "Could not claim this post.");
      await load();
      return;
    }
    if (result.alreadyShilled && !reshill) {
      setStatus("You already shilled this post. Use Reshill if you want another reply.");
      await load();
      return;
    }
    setStatus(result.missionId
      ? "Talk track copied. Reply on X, then paste YOUR reply URL here."
      : "Talk track copied. Reply composer is open.");
    await load();
  }

  async function focusRaid(post: FeedPost) {
    if (!wallet) {
      setStatus("Connect a wallet to call the raid.");
      return;
    }
    setBusy(true);
    const result = await runFocus({ communityId: getStoredCommunityId(), postId: post.id });
    setBusy(false);
    if (!result.ok) {
      setStatus(result.error || "Could not call the focus raid.");
      return;
    }
    setStatus(`Everyone reply to @${post.authorHandle} — do not split across other tweets.`);
    await load();
  }

  async function stopFocus() {
    if (!wallet) return;
    setBusy(true);
    const result = await clearFocus(getStoredCommunityId());
    setBusy(false);
    if (!result.ok) {
      setStatus(result.error || "Could not clear the focus raid.");
      return;
    }
    setStatus("Focus raid cleared.");
    await load();
  }

  const visibleKols = useMemo(() => {
    const q = kolQuery.replace(/^@/, "").toLowerCase().trim();
    if (!q) return feed?.kols ?? [];
    return (feed?.kols ?? []).filter(
      (kol) => kol.handle.toLowerCase().includes(q) || (kol.displayName || "").toLowerCase().includes(q)
    );
  }, [feed?.kols, kolQuery]);

  return (
    <main className="container">
      <header className="page-header">
        <div className="kicker">community campaigns</div>
        <h1>shill together</h1>
        <p className="muted page-lead">
          Share an X post for the room. Progress = % of members who open the track link (100% = everyone clicked). Browse the{" "}
          <Link href="/app/kols">weekly Top 100 KOLs</Link> and shill on X yourself.
        </p>
      </header>
      {feed && (
        <div className="row feed-toolbar">
          <span className="badge paid">{feed.ticker}</span>
          {feed.contractAddress && (
            <span className="badge mono-truncate" title={feed.contractAddress}>
              {feed.contractAddress.slice(0, 6)}…{feed.contractAddress.slice(-4)}
            </span>
          )}
          <span className="badge ok">Campaigns</span>
          <Link className="btn secondary btn-compact" href="/app/kols">
            Top 100 KOLs
          </Link>
          <button className="btn secondary btn-compact" type="button" disabled={busy} onClick={() => void load()}>
            Refresh
          </button>
        </div>
      )}
      <div className="card feed-share-box">
        <h3>Share a post for the community</h3>
        <p className="muted">
          Paste any X status URL. Members click the track link to open it on X — the bar fills as more of the room joins.
        </p>
        {connected ? (
          <div className="row feed-share-row">
            <input
              value={shareUrl}
              onChange={(e) => setShareUrl(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void sharePost()}
              placeholder="https://x.com/user/status/…"
              aria-label="X status URL to share"
            />
            <button className="btn" type="button" disabled={busy || !shareUrl.trim()} onClick={() => void sharePost()}>
              Start campaign
            </button>
          </div>
        ) : (
          <ConnectWalletButton />
        )}
      </div>

      {campaigns.length > 0 && (
        <section className="campaign-list" aria-label="Community shill campaigns">
          <h2 className="section-title" style={{ fontSize: "1.05rem", margin: "18px 0 10px" }}>
            Active campaigns
          </h2>
          {campaigns.map((campaign) => (
            <article key={campaign.campaignId} className="feed-callout">
              <div className="feed-callout-top">
                <span className="callout-handle">@{campaign.post.authorHandle}</span>
                <span className="badge">{campaign.uniqueClicks}/{campaign.memberCount} clicked</span>
                {campaign.youClicked && <span className="badge ok">You</span>}
                <span className="muted" style={{ marginLeft: "auto" }}>{timeAgo(campaign.createdAt)}</span>
                <span className={`callout-pnl ${campaign.percent >= 100 ? "up" : campaign.percent > 0 ? "live" : "flat"}`}>
                  {campaign.percent}%
                </span>
              </div>
              <p className="feed-callout-body">{campaign.post.text}</p>
              <div className="campaign-progress">
                <div className="campaign-progress-meta">
                  <span className="muted">Community shill progress</span>
                  <strong>{campaign.percent}%</strong>
                </div>
                <div className="health-bar-wrap">
                  <div className="health-bar-track">
                    <div
                      className="health-bar-fill"
                      style={{
                        width: `${Math.min(100, campaign.percent)}%`,
                        background: campaign.percent >= 100 ? "var(--mint)" : "var(--accent)"
                      }}
                    />
                  </div>
                </div>
              </div>
              <div className="row" style={{ marginTop: 10 }}>
                <button className="btn" type="button" disabled={busy} onClick={() => void openCampaign(campaign)}>
                  {campaign.youClicked ? "Open on X again" : "Open & shill"}
                </button>
                <a className="btn secondary" href={campaign.targetUrl} target="_blank" rel="noreferrer">
                  Direct X link
                </a>
              </div>
            </article>
          ))}
        </section>
      )}
      {feed?.focus && (
        <div className="feed-callout focus-raid">
          <div className="kicker">Focus raid — everyone here</div>
          <h3>Reply to @{feed.focus.authorHandle}</h3>
          <p className="feed-callout-body">{feed.focus.text}</p>
          <p className="muted">Same tweet, many replies. After you reply, paste YOUR status URL — not the KOL tweet.</p>
          <RaidScoreboard
            provedCount={feed.focus.provedCount ?? feed.posts.find((post) => post.id === feed.focus!.postId)?.provedCount}
            liveRaiderCount={feed.focus.liveRaiderCount ?? feed.posts.find((post) => post.id === feed.focus!.postId)?.liveRaiderCount}
            until={feed.focus.until}
          />
          <div className="row">
            <button className="btn" disabled={busy} onClick={() => void runShill({
              communityId: getStoredCommunityId(),
              postId: feed.focus!.postId
            }).then((result) => {
              if (!result.ok) setStatus(result.error || "Could not claim this post.");
              else setStatus("Everyone is on this tweet. Talk track copied — reply here, then paste YOUR reply URL.");
              return load();
            })}>
              Shill this tweet
            </button>
            <a className="btn secondary" href={feed.focus.url} target="_blank" rel="noreferrer">Open on X</a>
            {feed.you?.canSteerFocus && (
              <button className="btn secondary" disabled={busy} onClick={() => void stopFocus()}>Clear focus</button>
            )}
          </div>
          <ProofPaste
            communityId={getStoredCommunityId()}
            postId={feed.focus.postId}
            youShilled={Boolean(feed.focus.youShilled || feed.posts.find((post) => post.id === feed.focus!.postId)?.youShilled)}
            youProved={Boolean(feed.focus.youProved || feed.posts.find((post) => post.id === feed.focus!.postId)?.youProved)}
            xVerified={xVerified}
            onStatus={setStatus}
          />
        </div>
      )}
      {feed?.shillCopy && (
        <div className="feed-callout">
          <div className="feed-callout-top">
            <span className="callout-handle">talk track</span>
            <button className="btn secondary btn-compact" type="button" onClick={() => void copyText(feed.shillCopy || "").then((ok) => setStatus(ok ? "Talk track copied." : "Copy failed."))}>
              Copy
            </button>
          </div>
          <p className="feed-callout-body mono-truncate">{feed.shillCopy}</p>
        </div>
      )}
      <div className="row feed-toolbar">
        <button className={`btn secondary btn-compact${kind === "all" ? " active" : ""}`} type="button" onClick={() => setKind("all")}>All</button>
        <button className={`btn secondary btn-compact${kind === "KOL_POST" ? " active" : ""}`} type="button" onClick={() => setKind("KOL_POST")}>KOL</button>
        <button className={`btn secondary btn-compact${kind === "MENTION" ? " active" : ""}`} type="button" onClick={() => setKind("MENTION")}>Mentions</button>
        <select className="input" style={{ width: "auto", maxWidth: 140 }} value={sort} onChange={(e) => setSort(e.target.value as "new" | "hot")} aria-label="Sort">
          <option value="new">Newest</option>
          <option value="hot">Hottest</option>
        </select>
      </div>
      {feed && (feed.posts?.length ?? 0) === 0 && campaigns.length === 0 && (
        <div className="card">
          <EmptyState
            icon="feed"
            title="No campaigns yet"
            description="Share an X status URL above to start a community shill — or browse the weekly Top 100 KOLs and open them on X."
          />
        </div>
      )}
      <div className="feed-stream">
      {feed?.posts?.map((post) => {
        const kol = post.kol ?? feed.kols.find((item) => item.handle === post.authorHandle) ?? null;
        const focused = Boolean(post.focused || feed.focus?.postId === post.id);
        const dim = Boolean(feed.focus && !focused);
        const pnl = post.youProved
          ? "+scored"
          : post.youShilled
            ? "shilled"
            : focused
              ? "LIVE"
              : `${compact(post.heat ?? post.likeCount)} heat`;
        return (
        <article
          key={post.id}
          className={`feed-callout${post.kind === "MENTION" ? " next-play" : ""}${freshIds.includes(post.id) ? " live-new" : ""}${focused ? " focus-raid" : ""}${dim ? " dim" : ""}`}
        >
          <div className="feed-callout-top">
            {kol?.profileImageUrl
              ? <img src={kol.profileImageUrl} alt="" className="kol-avatar" />
              : <span className="kol-avatar fallback">@{post.authorHandle.slice(0, 1)}</span>}
            <span className="callout-handle">@{post.authorHandle}</span>
            <span className={`badge ${post.kind === "MENTION" ? "high" : "ok"}`}>
              {post.kind === "MENTION" ? "Mention" : "KOL"}
            </span>
            {post.sharedByWallet && <span className="badge">Shared</span>}
            {freshIds.includes(post.id) && <span className="badge high">New</span>}
            {focused && <span className="badge high">Focus</span>}
            {kol?.verified && <span className="badge ok">Verified</span>}
            <span className="muted" style={{ marginLeft: "auto" }}>{timeAgo(post.postedAt)}</span>
            <span className={`callout-pnl ${focused ? "live" : post.youProved || post.youShilled ? "up" : "flat"}`}>
              {pnl}
            </span>
          </div>
          <p className="feed-callout-body">{post.text}</p>
          <div className="feed-callout-meta">
            <span>{compact(post.likeCount)} likes</span>
            <span>{compact(post.replyCount)} replies</span>
            <span>{compact(post.viewCount)} views</span>
            {(post.provedCount ?? 0) > 0 && <span>{post.provedCount} scored</span>}
            {(post.liveRaiderCount ?? 0) > 0 && <span>{post.liveRaiderCount} live</span>}
            {typeof (kol?.followers ?? post.authorFollowers) === "number" && (kol?.followers ?? post.authorFollowers ?? 0) > 0 && (
              <span>{compact(kol?.followers ?? post.authorFollowers)} followers</span>
            )}
          </div>
          {(post.liveRaiders?.length ?? 0) > 0 && (
            <p className="muted">
              Live: {post.liveRaiders?.map((raider) => raider.you ? "you" : (raider.displayName || shortAddress(raider.wallet))).join(" · ")}
            </p>
          )}
          <div className="row">
            <a className="btn" href={post.url} target="_blank" rel="noreferrer">Open on X</a>
            {dim ? (
              <button
                className="btn secondary"
                disabled={busy}
                onClick={() => void runShill({
                  communityId: getStoredCommunityId(),
                  postId: feed.focus!.postId
                }).then((result) => {
                  setStatus(result.ok
                    ? "Talk track copied. Reply to the focus tweet, then paste YOUR reply URL here."
                    : (result.error || "Could not claim this post."));
                  return load();
                })}
              >
                Shill @{feed.focus?.authorHandle}
              </button>
            ) : post.youShilled ? (
              <button className="btn secondary" disabled={busy} onClick={() => void shill(post, true)}>
                Reshill
              </button>
            ) : (
              <button className="btn secondary" disabled={busy} onClick={() => void shill(post)}>
                {focused ? "Shill this tweet" : "Shill this"}
              </button>
            )}
            {connected && !focused && (!feed.focus || feed.you?.canSteerFocus) && (
              <button className="btn secondary" disabled={busy} onClick={() => void focusRaid(post)}>
                Everyone here
              </button>
            )}
            {connected && focused && feed.you?.canSteerFocus && (
              <button className="btn secondary" disabled={busy} onClick={() => void stopFocus()}>
                Clear focus
              </button>
            )}
            {(post.youShilled || post.youProved) && feed?.ticker && (
              <ShareOnX ticker={feed.ticker} action={post.youProved ? "proved a reply on" : "shilled"} />
            )}
            {post.missionId && (
              <Link href={`/app/missions/${post.missionId}`}>{focused ? "Other plays" : "Mission"}</Link>
            )}
          </div>
          {!dim && (
            <ProofPaste
              communityId={getStoredCommunityId()}
              postId={post.id}
              youShilled={Boolean(post.youShilled)}
              youProved={Boolean(post.youProved)}
              xVerified={xVerified}
              onStatus={setStatus}
            />
          )}
        </article>
        );
      })}
      </div>
      {status && <p>{status}</p>}
      <details className="card feed-tools">
        <summary>Filters, bookmarks & history</summary>
        <p className="muted">Tap a bookmark to filter the stream. Live detection uses the global top 100 KOLs.</p>
        {feed?.provider === "none" && (
          <p className="muted">Live follower refresh is off on this deploy — demo posts still stream.</p>
        )}
        <div className="row" style={{ marginTop: 8 }}>
          <input value={kolQuery} onChange={(e) => setKolQuery(e.target.value)} placeholder="Search KOL" style={{ maxWidth: 220 }} />
          <label>
            Min followers
            <select value={minFollowers} onChange={(e) => setMinFollowers(Number(e.target.value))}>
              <option value={0}>Any</option>
              <option value={10000}>10k+</option>
              <option value={50000}>50k+</option>
              <option value={100000}>100k+</option>
            </select>
          </label>
          <label>
            Min heat
            <select value={minEngagement} onChange={(e) => setMinEngagement(Number(e.target.value))}>
              <option value={0}>Any</option>
              <option value={50}>50+</option>
              <option value={200}>200+</option>
              <option value={1000}>1k+</option>
            </select>
          </label>
        </div>
        <div className="kol-grid">
          {visibleKols.map((kol) => (
            <button
              key={kol.id}
              type="button"
              className={`kol-card${kolFilter === kol.handle ? " selected" : ""}`}
              onClick={() => setKolFilter(kolFilter === kol.handle ? "" : kol.handle)}
            >
              {kol.profileImageUrl
                ? <img src={kol.profileImageUrl} alt="" className="kol-avatar" />
                : <span className="kol-avatar fallback">@{kol.handle.slice(0, 1)}</span>}
              <span>
                <strong>@{kol.handle}</strong>
                {kol.verified && <span className="badge ok">Verified</span>}
                <small>{compact(kol.followers)} followers · {compact(kol.stats?.heat ?? 0)} heat</small>
              </span>
            </button>
          ))}
        </div>
        <p className="muted" style={{ marginTop: 8 }}>
          Live detection uses the global top 100 crypto KOLs. Bookmarks here only filter the feed — they are not polled.
        </p>
        {connected ? (
          <div className="row" style={{ marginTop: 12 }}>
            <input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@username (bookmark)" style={{ maxWidth: 220 }} />
            <button className="btn secondary" disabled={busy} onClick={() => void addKol()}>Bookmark filter</button>
          </div>
        ) : (
          <ConnectWalletButton />
        )}
        <h3 style={{ marginTop: 16 }}>Shill history</h3>
        {(feed?.shillHistory?.length ?? 0) === 0 && <p className="muted">No shills recorded yet.</p>}
        {feed?.shillHistory?.map((item) => (
          <div key={item.id || `${item.feedPostId}-${item.at}`} className="row" style={{ marginBottom: 8 }}>
            {item.you && <span className="badge ok">You</span>}
            {item.reshill && <span className="badge">Reshill</span>}
            <strong>{item.displayName || (item.wallet ? shortAddress(item.wallet) : "Raider")}</strong>
            <span className="muted">
              {item.reshill ? "reshilled" : "shilled"} @{item.post?.authorHandle ?? "post"} · {timeAgo(item.at)}
            </span>
          </div>
        ))}
      </details>
      <nav className="ops-links" aria-label="Related">
        <Link href="/app/kols">top 100 kols</Link>
        <Link href="/app">missions</Link>
        <Link href="/app/leaderboard">legends</Link>
        <Link href="/app/alliances">alliances</Link>
        <Link href="/app/proof-gallery">gallery</Link>
      </nav>
    </main>
  );
}
