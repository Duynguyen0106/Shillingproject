"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import ConnectWalletButton from "../../ConnectWalletButton";
import EmptyState from "../../EmptyState";
import RoomRaidStrip from "../../RoomRaidStrip";
import RoomRaidTargets, { type RaidTarget } from "../../RoomRaidTargets";
import { API_BASE } from "../../../lib/config";
import { getStoredCommunity, getStoredCommunityId, storeCommunity } from "../../../lib/community";
import { authHeaders, getStoredWallet, shortAddress } from "../../../lib/session";
import { useConnectedWallet } from "../../../lib/useConnectedWallet";
import {
  copyText,
  FOCUS_EVENT,
  type FocusRaid,
  runFocus,
  runShill
} from "../../../lib/shillAction";

type ChatUser = {
  id: string;
  wallet: string;
  displayName: string | null;
  xHandle: string | null;
};

type ChatMessage = {
  id: string;
  communityId: string;
  body: string;
  createdAt: string;
  you: boolean;
  user: ChatUser;
};

type RoomCommunity = {
  id: string;
  name: string;
  ticker: string;
  chainId?: string | null;
  contractAddress?: string | null;
  imageUrl?: string | null;
  dexUrl?: string | null;
  description?: string | null;
};

type RoomPost = {
  id: string;
  kind?: string | null;
  url: string;
  authorHandle: string;
  text?: string | null;
  postedAt?: string;
  likeCount?: number | null;
  replyCount?: number | null;
  youShilled?: boolean;
};

type RoomResponse = {
  community: RoomCommunity;
  member: boolean;
  memberCount?: number;
  messages: ChatMessage[];
  posts?: RoomPost[];
  focus?: FocusRaid | null;
  canSteerFocus?: boolean;
  raidTargets?: RaidTarget[];
  weekKey?: string;
  note?: string;
};

type MarketData = {
  priceUsd: string;
  priceChange24h: number;
  volume24h: string;
  liquidity: string;
  fdv: string;
  dexUrl: string;
};

function labelFor(user: ChatUser, you: boolean): string {
  if (you) return "you";
  if (user.displayName?.trim()) return user.displayName.trim();
  if (user.xHandle) return `@${user.xHandle.replace(/^@/, "")}`;
  return shortAddress(user.wallet);
}

function timeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatCompact(n: number): string {
  if (!n || Number.isNaN(n)) return "—";
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

function formatPrice(n: number): string {
  if (!n || Number.isNaN(n)) return "—";
  if (n >= 1000) return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (n >= 1) return n.toFixed(4);
  if (n >= 0.0001) return n.toFixed(6);
  return n.toExponential(2);
}

function kindLabel(kind?: string | null): string {
  if (kind === "KOL_POST") return "KOL";
  if (kind === "MENTION") return "Mention";
  return kind || "Post";
}

export default function CommunityRoomPage() {
  const { connected } = useConnectedWallet();
  const [communityId, setCommunityId] = useState(getStoredCommunityId());
  const [data, setData] = useState<RoomResponse | null>(null);
  const [focus, setFocus] = useState<FocusRaid | null>(null);
  const [canSteer, setCanSteer] = useState(false);
  const [raidTargets, setRaidTargets] = useState<RaidTarget[]>([]);
  const [weekKey, setWeekKey] = useState<string | undefined>();
  const [market, setMarket] = useState<MarketData | null>(null);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [joining, setJoining] = useState(false);
  const [postBusy, setPostBusy] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [copied, setCopied] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const seenIds = useRef(new Set<string>());

  const scrollToBottom = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, []);

  const applyRoomBody = useCallback((body: RoomResponse) => {
    setData(body);
    setFocus(body.focus ?? null);
    setCanSteer(Boolean(body.canSteerFocus));
    setRaidTargets(body.raidTargets ?? []);
    setWeekKey(body.weekKey);
    seenIds.current = new Set(body.messages.map((m) => m.id));
    if (body.community) {
      storeCommunity({
        id: body.community.id,
        name: body.community.name,
        ticker: body.community.ticker,
        chainId: body.community.chainId,
        contractAddress: body.community.contractAddress,
        dexUrl: body.community.dexUrl
      });
    }
  }, []);

  const load = useCallback(async () => {
    const id = getStoredCommunityId();
    setCommunityId(id);
    if (!id) {
      setData(null);
      setFocus(null);
      setRaidTargets([]);
      setMarket(null);
      setStatus("Pick a trending coin on Home, or paste a CA in the top search.");
      return;
    }
    const res = await fetch(`${API_BASE}/communities/${id}/chat`, {
      cache: "no-store",
      headers: authHeaders()
    });
    if (!res.ok) {
      setData(null);
      setStatus("Could not load the community room.");
      return;
    }
    const body = (await res.json()) as RoomResponse;
    applyRoomBody(body);
    setStatus(body.member ? body.note || "" : "");
    requestAnimationFrame(scrollToBottom);
  }, [applyRoomBody, scrollToBottom]);

  useEffect(() => {
    void load();
    const onCommunity = () => void load();
    window.addEventListener("shillops-community", onCommunity);
    return () => window.removeEventListener("shillops-community", onCommunity);
  }, [load, connected]);

  useEffect(() => {
    const onFocus = (message: Event) => {
      const event = (message as CustomEvent<{ communityId?: string; focus?: FocusRaid | null }>).detail;
      if (event?.communityId && event.communityId !== getStoredCommunityId()) return;
      setFocus(event?.focus ?? null);
    };
    window.addEventListener(FOCUS_EVENT, onFocus);
    return () => window.removeEventListener(FOCUS_EVENT, onFocus);
  }, []);

  useEffect(() => {
    const ca = data?.community?.contractAddress;
    const chain = data?.community?.chainId || "solana";
    if (!ca) {
      setMarket(null);
      return;
    }
    let cancelled = false;
    fetch(`${API_BASE}/price?contract=${encodeURIComponent(ca)}&chain=${encodeURIComponent(chain)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d) setMarket(d as MarketData);
      })
      .catch(() => {
        if (!cancelled) setMarket(null);
      });
    return () => {
      cancelled = true;
    };
  }, [data?.community?.contractAddress, data?.community?.chainId]);

  useEffect(() => {
    if (!data?.member || !communityId) {
      setLive(false);
      return;
    }
    let chatSource: EventSource | null = null;
    let feedSource: EventSource | null = null;
    let pollTimer: number | undefined;
    try {
      chatSource = new EventSource(`${API_BASE}/communities/${communityId}/chat/live`);
      chatSource.addEventListener("hello", () => setLive(true));
      chatSource.addEventListener("chat", (ev) => {
        try {
          const payload = JSON.parse((ev as MessageEvent).data) as { message?: ChatMessage };
          const msg = payload.message;
          if (!msg?.id || seenIds.current.has(msg.id)) return;
          seenIds.current.add(msg.id);
          setData((current) =>
            current ? { ...current, messages: [...current.messages, msg].slice(-200) } : current
          );
          requestAnimationFrame(scrollToBottom);
        } catch {
          /* ignore */
        }
      });
      chatSource.onerror = () => {
        setLive(false);
        chatSource?.close();
        chatSource = null;
      };
    } catch {
      setLive(false);
    }

    try {
      feedSource = new EventSource(`${API_BASE}/communities/${communityId}/feed/live`);
      feedSource.addEventListener("focus", (ev) => {
        try {
          const payload = JSON.parse((ev as MessageEvent).data) as { focus?: FocusRaid | null };
          setFocus(payload.focus ?? null);
        } catch {
          /* ignore */
        }
      });
      feedSource.addEventListener("shill", (ev) => {
        try {
          const payload = JSON.parse((ev as MessageEvent).data) as {
            postId?: string;
            liveRaiderCount?: number;
            raiderCount?: number;
          };
          if (!payload.postId) return;
          setFocus((current) =>
            current && current.postId === payload.postId
              ? {
                  ...current,
                  liveRaiderCount: payload.liveRaiderCount ?? current.liveRaiderCount,
                  raiderCount: payload.raiderCount ?? current.raiderCount
                }
              : current
          );
        } catch {
          /* ignore */
        }
      });
    } catch {
      /* feed live optional */
    }

    pollTimer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void fetch(`${API_BASE}/communities/${communityId}/chat?limit=30`, {
        cache: "no-store",
        headers: authHeaders()
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((body: RoomResponse | null) => {
          if (!body) return;
          setData((current) => {
            if (!current) return body;
            const next = [...current.messages];
            for (const msg of body.messages ?? []) {
              if (seenIds.current.has(msg.id)) continue;
              seenIds.current.add(msg.id);
              next.push(msg);
            }
            return {
              ...current,
              messages: next.slice(-200),
              memberCount: body.memberCount ?? current.memberCount,
              posts: body.posts ?? current.posts,
              canSteerFocus: body.canSteerFocus ?? current.canSteerFocus,
              raidTargets: body.raidTargets ?? current.raidTargets,
              weekKey: body.weekKey ?? current.weekKey
            };
          });
          if (body.focus !== undefined) setFocus(body.focus ?? null);
          if (typeof body.canSteerFocus === "boolean") setCanSteer(body.canSteerFocus);
          if (body.raidTargets) setRaidTargets(body.raidTargets);
        })
        .catch(() => undefined);
    }, 12_000);

    return () => {
      chatSource?.close();
      feedSource?.close();
      if (pollTimer) window.clearInterval(pollTimer);
    };
  }, [communityId, data?.member, scrollToBottom]);

  async function join() {
    if (!connected) {
      setStatus("Connect a wallet and sign in first.");
      return;
    }
    const id = getStoredCommunityId();
    setJoining(true);
    const res = await fetch(`${API_BASE}/communities/${id}/join`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ wallet: getStoredWallet() })
    });
    const body = await res.json().catch(() => ({}));
    setJoining(false);
    if (!res.ok) {
      setStatus(body.error || "Could not join.");
      return;
    }
    setStatus("Joined — pick a Top 100 target and raid together.");
    await load();
  }

  async function send() {
    const text = draft.trim();
    if (!text || !data?.member) return;
    setBusy(true);
    const res = await fetch(`${API_BASE}/communities/${communityId}/chat`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ body: text })
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setStatus(body.error || "Could not send.");
      return;
    }
    const msg = body.message as ChatMessage | undefined;
    if (msg?.id && !seenIds.current.has(msg.id)) {
      seenIds.current.add(msg.id);
      setData((current) =>
        current ? { ...current, messages: [...current.messages, msg].slice(-200) } : current
      );
    }
    setDraft("");
    setStatus("");
    requestAnimationFrame(scrollToBottom);
  }

  async function copyCa(ca: string) {
    const ok = await copyText(ca);
    setCopied(ok);
    setStatus(ok ? "Contract copied." : "Copy failed.");
    window.setTimeout(() => setCopied(false), 1600);
  }

  async function raidPost(post: RoomPost) {
    setPostBusy(post.id);
    const result = focus
      ? await runShill({ communityId, postId: post.id })
      : await runFocus({ communityId, postId: post.id });
    setPostBusy(null);
    if (!result.ok) {
      setStatus(result.error || "Could not start the raid.");
      if ("focus" in result && result.focus) setFocus(result.focus);
      return;
    }
    if (result.focus) setFocus(result.focus);
    if (!focus) {
      // After setting focus, open shill kit
      const shill = await runShill({ communityId, postId: post.id });
      if (shill.focus) setFocus(shill.focus);
      setStatus(
        shill.ok
          ? `Raid live on @${post.authorHandle} — reply on X, then paste proof.`
          : shill.error || `Raid live on @${post.authorHandle}.`
      );
      return;
    }
    setStatus(`Shilled @${post.authorHandle} — paste YOUR reply URL in the raid strip.`);
  }

  const stored = getStoredCommunity();
  const titleTicker = data?.community?.ticker || stored?.ticker || "community";
  const ca = data?.community?.contractAddress || stored?.contractAddress;
  const chainId = data?.community?.chainId || stored?.chainId;
  const posts = data?.posts ?? [];
  const up = (market?.priceChange24h ?? 0) >= 0;
  const dexHref = market?.dexUrl || data?.community?.dexUrl || undefined;
  const focusLive = Boolean(focus);

  return (
    <main className="container chat-page room-page">
      {!communityId && (
        <div className="card" style={{ marginTop: 12 }}>
          <EmptyState
            icon="◇"
            title="Pick a coin"
            description="Open Home for top trending, or paste a contract in the top bar."
            actionHref="/app/leaderboard"
            actionLabel="See trending →"
          />
        </div>
      )}

      {data?.community && (
        <section className="room-coin-header" aria-label="Coin info">
          <div className="room-identity">
            {data.community.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={data.community.imageUrl} alt="" className="room-avatar" />
            ) : (
              <div className="room-avatar room-avatar-fallback" aria-hidden>
                $
              </div>
            )}
            <div className="room-identity-copy">
              <div className="room-identity-top">
                <h1 className="room-title">${data.community.ticker}</h1>
                <span className="room-name">{data.community.name}</span>
                {typeof data.memberCount === "number" && (
                  <span className="badge">{data.memberCount} members</span>
                )}
                {data.member && (
                  <span className={`badge ${live ? "ok" : "caution"}`}>
                    {live ? "Live" : "Polling"}
                  </span>
                )}
                {focusLive && <span className="badge paid">Raid live</span>}
              </div>
              {ca && (
                <p className="room-ca muted">
                  <button
                    type="button"
                    className="room-ca-btn"
                    onClick={() => void copyCa(ca)}
                    title={ca}
                  >
                    {shortAddress(ca)}
                    {copied ? " · copied" : " · copy"}
                  </button>
                  {chainId ? <span> · {chainId}</span> : null}
                </p>
              )}
              {data.community.description ? (
                <p className="muted room-desc">{data.community.description}</p>
              ) : null}
            </div>
          </div>

          <div className="room-stats" aria-label="Market">
            {market ? (
              <>
                <div className="room-stat room-stat-main">
                  <span className="muted">Price</span>
                  <strong>${formatPrice(parseFloat(market.priceUsd))}</strong>
                  <span className={`room-chg ${up ? "up" : "down"}`}>
                    {up ? "▲" : "▼"} {Math.abs(market.priceChange24h).toFixed(2)}%
                  </span>
                </div>
                <div className="room-stat">
                  <span className="muted">Vol 24h</span>
                  <strong>{formatCompact(parseFloat(market.volume24h))}</strong>
                </div>
                <div className="room-stat">
                  <span className="muted">Liq</span>
                  <strong>{formatCompact(parseFloat(market.liquidity))}</strong>
                </div>
                <div className="room-stat">
                  <span className="muted">FDV</span>
                  <strong>{formatCompact(parseFloat(market.fdv))}</strong>
                </div>
              </>
            ) : (
              <p className="muted">{ca ? "Loading market…" : "No contract bound for market data."}</p>
            )}
          </div>

          <div className="room-actions row">
            {dexHref && (
              <a className="btn secondary btn-compact" href={dexHref} target="_blank" rel="noreferrer">
                DexScreener
              </a>
            )}
            {chainId && ca && (
              <Link className="btn secondary btn-compact" href={`/c/${chainId}/${ca}`}>
                More details
              </Link>
            )}
            <Link className="btn secondary btn-compact" href="/app/leaderboard">
              Trending
            </Link>
            <Link className="btn secondary btn-compact" href="/app/kols">
              Top 100 KOLs
            </Link>
          </div>
        </section>
      )}

      {!connected && communityId && data && (
        <div className="card room-join-card">
          <h3>Join ${data.community.ticker}</h3>
          <p className="muted">
            Connect a wallet to join — unlocks Top 100 raids, X posts, and member chat.
          </p>
          <ConnectWalletButton />
        </div>
      )}

      {connected && data && !data.member && (
        <div className="card room-join-card">
          <h3>Join ${data.community.ticker}</h3>
          <p className="muted">
            Membership unlocks war-room raids on Top 100 KOLs, recent X posts, and chat.
          </p>
          <button className="btn" type="button" disabled={joining} onClick={() => void join()}>
            {joining ? "Joining…" : `Join $${data.community.ticker}`}
          </button>
        </div>
      )}

      {data?.member && focus && (
        <RoomRaidStrip
          communityId={communityId}
          focus={focus}
          canSteer={canSteer}
          onFocusChange={setFocus}
          onStatus={setStatus}
        />
      )}

      {data?.member && (
        <RoomRaidTargets
          communityId={communityId}
          targets={raidTargets}
          weekKey={weekKey}
          focusLive={focusLive}
          canSteer={canSteer}
          onFocusChange={setFocus}
          onStatus={setStatus}
        />
      )}

      {data?.member && !focusLive && (
        <section className="room-posts-section" aria-label="Recent X activity">
          <div className="room-section-head">
            <h2>Recent on X</h2>
            <p className="muted">Mentions and shared posts — Raid this to stack the room on one tweet.</p>
          </div>
          {posts.length === 0 ? (
            <p className="muted">No recent posts yet — pick a Top 100 target above, or wait for mentions.</p>
          ) : (
            <div className="room-posts-list">
              {posts.map((post) => (
                <article key={post.id} className="room-x-post">
                  <div className="room-x-meta">
                    <span className="badge">{kindLabel(post.kind)}</span>
                    <strong>@{post.authorHandle}</strong>
                    {post.postedAt && (
                      <span className="muted">{new Date(post.postedAt).toLocaleString()}</span>
                    )}
                  </div>
                  {post.text ? <p className="room-x-body">{post.text}</p> : null}
                  <div className="row">
                    <button
                      type="button"
                      className="btn btn-compact"
                      disabled={postBusy === post.id}
                      onClick={() => void raidPost(post)}
                    >
                      {postBusy === post.id ? "…" : "Raid this"}
                    </button>
                    <a className="btn secondary btn-compact" href={post.url} target="_blank" rel="noreferrer">
                      Open on X
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {data?.member && focusLive && (
        <p className="muted room-raid-lock">
          Raid in progress — other posts are paused so the room stays on @{focus?.authorHandle}.
          {canSteer ? " As lead you can retarget above." : ""}
        </p>
      )}

      {data?.member && (
        <section className="chat-shell room-chat" aria-label="Community chat">
          <div className="room-section-head room-chat-head">
            <h2>Community chat</h2>
            <p className="muted">
              {focusLive
                ? `Coordinate the @${focus?.authorHandle} raid for $${titleTicker}.`
                : `Talk with members of $${titleTicker}.`}
            </p>
          </div>
          <div className="chat-stream">
            {data.messages.length === 0 && (
              <p className="muted chat-empty">No messages yet — say gm.</p>
            )}
            {data.messages.map((msg) => (
              <article
                key={msg.id}
                className={`chat-bubble${msg.you ? " chat-bubble-you" : ""}`}
              >
                <div className="chat-bubble-meta">
                  <strong>{labelFor(msg.user, msg.you)}</strong>
                  <span className="muted">{timeLabel(msg.createdAt)}</span>
                </div>
                <p className="chat-bubble-body">{msg.body}</p>
              </article>
            ))}
            <div ref={bottomRef} />
          </div>
          <form
            className="chat-composer"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <input
              className="input chat-input"
              value={draft}
              maxLength={500}
              placeholder={`Message $${titleTicker}…`}
              aria-label="Chat message"
              onChange={(e) => setDraft(e.target.value)}
              disabled={busy}
            />
            <button className="btn" type="submit" disabled={busy || !draft.trim()}>
              {busy ? "…" : "Send"}
            </button>
          </form>
        </section>
      )}

      {data?.member && (
        <p className="muted room-feed-link">
          Power ops: <Link href="/app/feed">full shill feed</Link>
        </p>
      )}

      {status && <p className="muted" style={{ marginTop: 10 }}>{status}</p>}
    </main>
  );
}
