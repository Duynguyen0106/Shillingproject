"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import ConnectWalletButton from "../../ConnectWalletButton";
import EmptyState from "../../EmptyState";
import ProofPaste from "../../ProofPaste";
import RaidScoreboard from "../../RaidScoreboard";
import TokenPriceCard from "../../TokenPriceCard";
import { API_BASE } from "../../../lib/config";
import { getStoredCommunity, getStoredCommunityId, storeCommunity } from "../../../lib/community";
import {
  copyText,
  FOCUS_EVENT,
  PROOF_EVENT,
  RAID_EVENT,
  runShill,
  SHILL_EVENT,
  type FocusRaid
} from "../../../lib/shillAction";
import { authHeaders, getStoredWallet, shortAddress } from "../../../lib/session";
import { useConnectedWallet } from "../../../lib/useConnectedWallet";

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
  youShilled?: boolean;
  youProved?: boolean;
  liveRaiderCount?: number;
  heat?: number;
};

type RoomResponse = {
  community: RoomCommunity;
  member: boolean;
  memberCount?: number;
  messages: ChatMessage[];
  focus?: FocusRaid | null;
  talkTrack?: string | null;
  shillCopy?: string | null;
  posts?: RoomPost[];
  note?: string;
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

export default function CommunityRoomPage() {
  const { connected } = useConnectedWallet();
  const [communityId, setCommunityId] = useState(getStoredCommunityId());
  const [data, setData] = useState<RoomResponse | null>(null);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [shillBusy, setShillBusy] = useState(false);
  const [joining, setJoining] = useState(false);
  const [live, setLive] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const seenIds = useRef(new Set<string>());

  const scrollToBottom = useCallback(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, []);

  const load = useCallback(async () => {
    const id = getStoredCommunityId();
    setCommunityId(id);
    if (!id) {
      setData(null);
      setStatus("Find a coin, join its community, then this room opens with coin info, chat, and shill.");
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
    setData(body);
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
    setStatus(body.note || "");
    requestAnimationFrame(scrollToBottom);
  }, [scrollToBottom]);

  useEffect(() => {
    void load();
    const onCommunity = () => void load();
    window.addEventListener("shillops-community", onCommunity);
    return () => window.removeEventListener("shillops-community", onCommunity);
  }, [load, connected]);

  useEffect(() => {
    if (!data?.member || !communityId) return;
    const onFocus = (message: Event) => {
      const event = (message as CustomEvent<{ communityId?: string; focus?: FocusRaid | null }>).detail;
      if (event?.communityId && event.communityId !== communityId) return;
      setData((current) => (current ? { ...current, focus: event?.focus ?? null } : current));
    };
    const onShill = (message: Event) => {
      const event = (message as CustomEvent<{
        communityId?: string;
        postId?: string;
        liveRaiderCount?: number;
      }>).detail;
      if (event?.communityId && event.communityId !== communityId) return;
      setData((current) => {
        if (!current) return current;
        const posts = (current.posts ?? []).map((post) =>
          post.id === event.postId
            ? { ...post, youShilled: true, liveRaiderCount: event.liveRaiderCount ?? post.liveRaiderCount }
            : post
        );
        let focus = current.focus ?? null;
        if (focus && focus.postId === event.postId) {
          focus = {
            ...focus,
            youShilled: true,
            liveRaiderCount: event.liveRaiderCount ?? focus.liveRaiderCount
          };
        }
        return { ...current, posts, focus };
      });
    };
    const onRaid = (message: Event) => {
      const event = (message as CustomEvent<{
        communityId?: string;
        postId?: string;
        liveRaiderCount?: number;
      }>).detail;
      if (event?.communityId && event.communityId !== communityId) return;
      setData((current) => {
        if (!current?.focus || current.focus.postId !== event.postId) return current;
        return {
          ...current,
          focus: { ...current.focus, liveRaiderCount: event.liveRaiderCount ?? current.focus.liveRaiderCount }
        };
      });
    };
    const onProof = (message: Event) => {
      const event = (message as CustomEvent<{
        communityId?: string;
        postId?: string;
        provedCount?: number;
        you?: boolean;
      }>).detail;
      if (event?.communityId && event.communityId !== communityId) return;
      setData((current) => {
        if (!current?.focus || current.focus.postId !== event.postId) return current;
        return {
          ...current,
          focus: {
            ...current.focus,
            youProved: current.focus.youProved || Boolean(event.you),
            provedCount: event.provedCount ?? current.focus.provedCount
          }
        };
      });
    };
    window.addEventListener(FOCUS_EVENT, onFocus);
    window.addEventListener(SHILL_EVENT, onShill);
    window.addEventListener(RAID_EVENT, onRaid);
    window.addEventListener(PROOF_EVENT, onProof);
    return () => {
      window.removeEventListener(FOCUS_EVENT, onFocus);
      window.removeEventListener(SHILL_EVENT, onShill);
      window.removeEventListener(RAID_EVENT, onRaid);
      window.removeEventListener(PROOF_EVENT, onProof);
    };
  }, [communityId, data?.member]);

  // Live SSE + light poll fallback
  useEffect(() => {
    if (!data?.member || !communityId) {
      setLive(false);
      return;
    }
    let source: EventSource | null = null;
    let pollTimer: number | undefined;
    try {
      source = new EventSource(`${API_BASE}/communities/${communityId}/chat/live`);
      source.addEventListener("hello", () => setLive(true));
      source.addEventListener("chat", (ev) => {
        try {
          const payload = JSON.parse((ev as MessageEvent).data) as {
            message?: ChatMessage;
          };
          const msg = payload.message;
          if (!msg?.id || seenIds.current.has(msg.id)) return;
          seenIds.current.add(msg.id);
          setData((current) => {
            if (!current) return current;
            return { ...current, messages: [...current.messages, msg].slice(-200) };
          });
          requestAnimationFrame(scrollToBottom);
        } catch {
          /* ignore bad frames */
        }
      });
      source.onerror = () => {
        setLive(false);
        source?.close();
        source = null;
      };
    } catch {
      setLive(false);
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
              focus: body.focus ?? current.focus,
              shillCopy: body.shillCopy ?? current.shillCopy,
              talkTrack: body.talkTrack ?? current.talkTrack,
              posts: body.posts ?? current.posts
            };
          });
        })
        .catch(() => undefined);
    }, 12_000);

    return () => {
      source?.close();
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
    setStatus("Joined — coin, chat, and shill are live in this room.");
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

  async function shillPost(postId: string) {
    if (!communityId) return;
    setShillBusy(true);
    const result = await runShill({ communityId, postId });
    setShillBusy(false);
    if (!result.ok) {
      setStatus(result.error || "Could not claim this post.");
      return;
    }
    setStatus(
      result.alreadyShilled
        ? "Already shilled — paste YOUR reply URL below."
        : "Talk track copied. Reply on X, then paste YOUR status URL."
    );
    await load();
  }

  const stored = getStoredCommunity();
  const titleTicker = data?.community?.ticker || stored?.ticker || "community";
  const ca = data?.community?.contractAddress || stored?.contractAddress;
  const chainId = data?.community?.chainId || stored?.chainId;
  const focus = data?.focus ?? null;
  const posts = data?.posts ?? [];

  return (
    <main className="container chat-page room-page">
      <header className="page-header">
        <div className="kicker">community room</div>
        <h1>${titleTicker}</h1>
        <p className="muted page-lead">
          One place after join: coin info, live chat with members, and shill without bouncing to another screen.
        </p>
      </header>

      <div className="row feed-toolbar">
        {data?.community && <span className="badge paid">${data.community.ticker}</span>}
        {typeof data?.memberCount === "number" && (
          <span className="badge">{data.memberCount} members</span>
        )}
        {data?.member && (
          <span className={`badge ${live ? "ok" : "caution"}`}>{live ? "Live" : "Polling"}</span>
        )}
        <Link className="btn secondary btn-compact" href="/app/discover">
          Find a coin
        </Link>
        {chainId && ca && (
          <Link className="btn secondary btn-compact" href={`/c/${chainId}/${ca}`}>
            Token hub
          </Link>
        )}
        {data?.community?.dexUrl && (
          <a className="btn secondary btn-compact" href={data.community.dexUrl} target="_blank" rel="noreferrer">
            DexScreener
          </a>
        )}
      </div>

      {!communityId && (
        <div className="card" style={{ marginTop: 12 }}>
          <EmptyState
            icon="◇"
            title="No community selected"
            description="Search or pick a trending coin, join, then this room opens with price, chat, and shill."
            actionHref="/app/discover"
            actionLabel="Find a coin →"
          />
        </div>
      )}

      {data?.community && (
        <section className="room-coin" aria-label="Coin info">
          <div className="room-coin-meta">
            <div>
              <strong>{data.community.name}</strong>
              <span className="muted"> · ${data.community.ticker}</span>
            </div>
            {ca && (
              <p className="muted mono-truncate" title={ca}>
                {shortAddress(ca)}
                {chainId ? ` · ${chainId}` : ""}
              </p>
            )}
            {data.community.description && (
              <p className="muted room-coin-desc">{data.community.description}</p>
            )}
          </div>
          <TokenPriceCard
            ticker={data.community.ticker}
            contractAddress={ca}
            chainId={chainId}
            dexUrl={data.community.dexUrl}
          />
        </section>
      )}

      {!connected && communityId && (
        <div className="card" style={{ marginTop: 12 }}>
          <p className="muted">Connect a wallet to join, chat, and shill in this room.</p>
          <ConnectWalletButton />
        </div>
      )}

      {connected && data && !data.member && (
        <div className="card" style={{ marginTop: 12 }}>
          <h3>Join ${data.community.ticker}</h3>
          <p className="muted">
            Membership unlocks member chat and one-tap shill on the focus raid and recent posts.
          </p>
          <button className="btn" type="button" disabled={joining} onClick={() => void join()}>
            {joining ? "Joining…" : `Join $${data.community.ticker}`}
          </button>
        </div>
      )}

      {data?.member && (
        <section className="room-shill" aria-label="Shill now">
          <div className="kicker">shill now</div>
          {data.shillCopy && (
            <div className="feed-callout">
              <div className="feed-callout-top">
                <span className="callout-handle">talk track</span>
                <button
                  className="btn secondary btn-compact"
                  type="button"
                  onClick={() =>
                    void copyText(data.shillCopy || "").then((ok) =>
                      setStatus(ok ? "Talk track copied." : "Copy failed.")
                    )
                  }
                >
                  Copy
                </button>
              </div>
              <p className="feed-callout-body mono-truncate">{data.shillCopy}</p>
            </div>
          )}

          {focus ? (
            <div className="feed-callout focus-raid">
              <div className="kicker">Focus raid — everyone here</div>
              <h3>Reply to @{focus.authorHandle}</h3>
              {focus.text ? <p className="feed-callout-body">{focus.text}</p> : null}
              <RaidScoreboard
                provedCount={focus.provedCount}
                liveRaiderCount={focus.liveRaiderCount}
                until={focus.until}
              />
              <div className="row">
                {!focus.youShilled && (
                  <button
                    className="btn"
                    type="button"
                    disabled={shillBusy}
                    onClick={() => void shillPost(focus.postId)}
                  >
                    {shillBusy ? "…" : "Shill this tweet"}
                  </button>
                )}
                <a className="btn secondary" href={focus.url} target="_blank" rel="noreferrer">
                  Open on X
                </a>
              </div>
              <ProofPaste
                communityId={communityId}
                postId={focus.postId}
                youShilled={Boolean(focus.youShilled)}
                youProved={Boolean(focus.youProved)}
                onStatus={setStatus}
              />
            </div>
          ) : (
            <p className="muted">No focus raid yet — pick a recent post below or open the full shill feed.</p>
          )}

          {posts.length > 0 && (
            <div className="room-posts">
              {posts.slice(0, 4).map((post) => (
                <article key={post.id} className="room-post">
                  <div className="feed-callout-top">
                    <span className="callout-handle">@{post.authorHandle}</span>
                    {post.youShilled && <span className="badge ok">shilled</span>}
                  </div>
                  {post.text ? <p className="feed-callout-body">{post.text.slice(0, 160)}</p> : null}
                  <div className="row">
                    {!post.youShilled ? (
                      <button
                        className="btn btn-compact"
                        type="button"
                        disabled={shillBusy}
                        onClick={() => void shillPost(post.id)}
                      >
                        Shill
                      </button>
                    ) : (
                      <ProofPaste
                        compact
                        communityId={communityId}
                        postId={post.id}
                        youShilled
                        youProved={Boolean(post.youProved)}
                        onStatus={setStatus}
                      />
                    )}
                    <a className="btn secondary btn-compact" href={post.url} target="_blank" rel="noreferrer">
                      Open
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}

          <p className="muted">
            Need filters or more posts?{" "}
            <Link href="/app/feed">Open full shill feed →</Link>
          </p>
        </section>
      )}

      {data?.member && (
        <section className="chat-shell" aria-label="Community chat">
          <div className="chat-stream" ref={listRef}>
            {data.messages.length === 0 && (
              <p className="muted chat-empty">No messages yet — say gm and open the room.</p>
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

      {status && <p className="muted" style={{ marginTop: 10 }}>{status}</p>}

      <nav className="ops-links" aria-label="Related">
        <Link href="/app/discover">find</Link>
        <Link href="/app/feed">full shill feed</Link>
        <Link href="/app/leaderboard">legends</Link>
      </nav>
    </main>
  );
}
