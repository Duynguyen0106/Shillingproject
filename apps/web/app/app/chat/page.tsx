"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import ConnectWalletButton from "../../ConnectWalletButton";
import EmptyState from "../../EmptyState";
import { API_BASE } from "../../../lib/config";
import { getStoredCommunity, getStoredCommunityId, storeCommunity } from "../../../lib/community";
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

type ChatCommunity = {
  id: string;
  name: string;
  ticker: string;
  chainId?: string | null;
  contractAddress?: string | null;
  imageUrl?: string | null;
};

type ChatResponse = {
  community: ChatCommunity;
  member: boolean;
  memberCount?: number;
  messages: ChatMessage[];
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

export default function CommunityChatPage() {
  const { connected } = useConnectedWallet();
  const [communityId, setCommunityId] = useState(getStoredCommunityId());
  const [data, setData] = useState<ChatResponse | null>(null);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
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
      setStatus("Pick a coin on Find, then join its community to chat.");
      return;
    }
    const res = await fetch(`${API_BASE}/communities/${id}/chat`, {
      cache: "no-store",
      headers: authHeaders()
    });
    if (!res.ok) {
      setData(null);
      setStatus("Could not load community chat.");
      return;
    }
    const body = (await res.json()) as ChatResponse;
    setData(body);
    seenIds.current = new Set(body.messages.map((m) => m.id));
    if (body.community) {
      storeCommunity({
        id: body.community.id,
        name: body.community.name,
        ticker: body.community.ticker,
        chainId: body.community.chainId,
        contractAddress: body.community.contractAddress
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
        .then((body: ChatResponse | null) => {
          if (!body?.messages?.length) return;
          setData((current) => {
            if (!current) return body;
            const next = [...current.messages];
            for (const msg of body.messages) {
              if (seenIds.current.has(msg.id)) continue;
              seenIds.current.add(msg.id);
              next.push(msg);
            }
            return { ...current, messages: next.slice(-200), memberCount: body.memberCount };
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
    setStatus("Joined — say gm to the room.");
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

  const stored = getStoredCommunity();
  const titleTicker = data?.community?.ticker || stored?.ticker || "community";

  return (
    <main className="container chat-page">
      <header className="page-header">
        <div className="kicker">community room</div>
        <h1>${titleTicker} chat</h1>
        <p className="muted page-lead">
          Talk with everyone who joined this coin. Find a mint, join, then chat here.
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
        {data?.community?.chainId && data.community.contractAddress && (
          <Link
            className="btn secondary btn-compact"
            href={`/c/${data.community.chainId}/${data.community.contractAddress}`}
          >
            Token hub
          </Link>
        )}
      </div>

      {!connected && (
        <div className="card" style={{ marginTop: 12 }}>
          <p className="muted">Connect a wallet to join and chat with the community.</p>
          <ConnectWalletButton />
        </div>
      )}

      {connected && data && !data.member && (
        <div className="card" style={{ marginTop: 12 }}>
          <h3>Join to chat</h3>
          <p className="muted">
            You need to be a member of ${data.community.ticker} before messages appear.
          </p>
          <button className="btn" type="button" disabled={joining} onClick={() => void join()}>
            {joining ? "Joining…" : `Join $${data.community.ticker}`}
          </button>
        </div>
      )}

      {!data && (
        <div className="card" style={{ marginTop: 12 }}>
          <EmptyState
            icon="◇"
            title="No community selected"
            description="Search or pick a trending coin, join its community, then come back to chat."
            actionHref="/app/discover"
            actionLabel="Find a coin →"
          />
        </div>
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
        <Link href="/app/feed">shill</Link>
        <Link href="/app/leaderboard">legends</Link>
      </nav>
    </main>
  );
}
