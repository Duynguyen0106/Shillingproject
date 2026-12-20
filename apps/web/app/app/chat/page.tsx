"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import ConnectWalletButton from "../../ConnectWalletButton";
import JoinNameCard, { needsRoomName } from "../../JoinNameCard";
import EmptyState from "../../EmptyState";
import RoomBuyTicker, { type BuyTapeItem } from "../../RoomBuyTicker";
import RoomJoinedList from "../../RoomJoinedList";
import RoomRaidPanel from "../../RoomRaidPanel";
import RoomRaidStrip from "../../RoomRaidStrip";
import type { RaidTarget } from "../../RoomRaidTargets";
import RoomShillTrack from "../../RoomShillTrack";
import RoomLeadTools from "../../RoomLeadTools";
import { API_BASE } from "../../../lib/config";
import { clearStoredCommunity, getStoredCommunity, getStoredCommunityId, storeCommunity } from "../../../lib/community";
import { authHeaders, getStoredDisplayName, getStoredWallet, shortAddress } from "../../../lib/session";
import { useConnectedWallet } from "../../../lib/useConnectedWallet";
import { extractXStatusUrl } from "../../../lib/playbook";
import { startRaidFromXUrl } from "../../../lib/raidStart";
import {
  FOCUS_EVENT,
  PROOF_EVENT,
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

type ChatMessageKind = "USER" | "RAID" | "BUY" | "SYSTEM";

type ChatMessage = {
  id: string;
  communityId: string;
  kind?: ChatMessageKind;
  body: string;
  meta?: Record<string, unknown> | null;
  createdAt: string;
  you: boolean;
  user: ChatUser | null;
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
  roomNote?: string | null;
  xCommunityUrl?: string | null;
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
  you?: { role?: string; isLead?: boolean } | null;
  memberCount?: number;
  members?: Array<{
    wallet: string;
    displayName?: string | null;
    xHandle?: string | null;
    role?: string;
  }>;
  messages: ChatMessage[];
  posts?: RoomPost[];
  focus?: FocusRaid | null;
  canSteerFocus?: boolean;
  raidTargets?: RaidTarget[];
  weekKey?: string;
  note?: string;
  lead?: { vacant?: boolean; reason?: string | null; wallet?: string | null } | null;
  buyAlerts?: { configured?: boolean; chainSupported?: boolean; minUsd?: number } | null;
  talkTrack?: string | null;
  pinnedMissionId?: string | null;
  openReports?: number;
  hasMore?: boolean;
};

type MarketData = {
  priceUsd: string;
  priceChange24h: number;
  volume24h: string;
  liquidity: string;
  fdv: string;
  dexUrl: string;
};

function sameWallet(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  if (a.startsWith("0x") && b.startsWith("0x")) return a.toLowerCase() === b.toLowerCase();
  return a === b;
}

function markOwnMessages(messages: ChatMessage[]): ChatMessage[] {
  const wallet = getStoredWallet();
  return messages.map((msg) => ({ ...msg, you: sameWallet(msg.user?.wallet, wallet) }));
}

function labelFor(user: ChatUser | null, you: boolean, kind?: ChatMessageKind): string {
  if (kind === "RAID") return "raid";
  if (kind === "BUY") return "buy";
  if (kind === "SYSTEM") return "room";
  if (you) return "you";
  if (!user) return "room";
  if (user.displayName?.trim()) return user.displayName.trim();
  if (user.xHandle) return `@${user.xHandle.replace(/^@/, "")}`;
  return shortAddress(user.wallet);
}

function buySide(msg: ChatMessage): "buy" | "sell" {
  const side = String(msg.meta?.side || "").toLowerCase();
  if (side === "sell") return "sell";
  if ((msg.body || "").trim().toUpperCase().startsWith("SELL")) return "sell";
  return "buy";
}

function bubbleClass(msg: ChatMessage): string {
  const kind = msg.kind || "USER";
  if (kind === "RAID") return "chat-bubble chat-bubble-raid";
  if (kind === "BUY") {
    return buySide(msg) === "sell" ? "chat-bubble chat-bubble-sell" : "chat-bubble chat-bubble-buy";
  }
  if (kind === "SYSTEM") return "chat-bubble chat-bubble-system";
  return `chat-bubble${msg.you ? " chat-bubble-you" : ""}`;
}

function solscanTxUrl(txSig: unknown): string | null {
  const sig = typeof txSig === "string" ? txSig.trim() : "";
  if (!sig) return null;
  return `https://solscan.io/tx/${encodeURIComponent(sig.split(":")[0])}`;
}

function RoomNoteEditor({
  initial,
  onSave
}: {
  initial: string;
  onSave: (note: string) => void;
}) {
  const [note, setNote] = useState(initial);
  useEffect(() => {
    setNote(initial);
  }, [initial]);
  return (
    <div className="card room-note-form">
      <label>
        Room note
        <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={280} />
      </label>
      <button type="button" className="btn secondary btn-compact" onClick={() => onSave(note)}>
        Save note
      </button>
    </div>
  );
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

function kindLabel(kind?: string | null): string {
  if (kind === "KOL_POST") return "KOL";
  if (kind === "MENTION") return "Mention";
  return kind || "Post";
}

function CommunityRoomInner() {
  const { connected } = useConnectedWallet();
  const router = useRouter();
  const searchParams = useSearchParams();
  const roomParam = searchParams.get("c") || "";
  const enterParam = searchParams.get("enter") || "";
  const inRoom = enterParam === "1" || Boolean(roomParam);
  const [communityId, setCommunityId] = useState(() =>
    inRoom ? roomParam || getStoredCommunityId("") : ""
  );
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
  const [askName, setAskName] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [postBusy, setPostBusy] = useState<string | null>(null);
  const [bubbleRaidBusy, setBubbleRaidBusy] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [roomLoading, setRoomLoading] = useState(false);
  const [liveBuys, setLiveBuys] = useState<BuyTapeItem[]>([]);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const seenIds = useRef(new Set<string>());

  const scrollToBottom = useCallback(() => {
    // Scroll only the chat stream — never the page (scrollIntoView was yanking mobile fold).
    const stream = bottomRef.current?.parentElement;
    if (stream) {
      stream.scrollTop = stream.scrollHeight;
      return;
    }
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
  }, []);

  const applyRoomBody = useCallback((body: RoomResponse) => {
    const messages = markOwnMessages(body.messages ?? []);
    setData({ ...body, messages });
    setFocus(body.focus ?? null);
    setCanSteer(Boolean(body.canSteerFocus));
    setRaidTargets(body.raidTargets ?? []);
    setWeekKey(body.weekKey);
    seenIds.current = new Set(messages.map((m) => m.id));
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
    if (!inRoom) {
      setData(null);
      setFocus(null);
      setRaidTargets([]);
      setMarket(null);
      setStatus("");
      setRoomLoading(false);
      return;
    }
    const paramId = searchParams.get("c");
    const id = paramId || getStoredCommunityId("");
    setCommunityId(id);
    if (!id) {
      setData(null);
      setFocus(null);
      setRaidTargets([]);
      setMarket(null);
      setRoomLoading(false);
      setStatus("Pick a community from your list, or join one on Home.");
      return;
    }
    setRoomLoading(true);
    try {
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
      setStatus("");
      requestAnimationFrame(scrollToBottom);
    } finally {
      setRoomLoading(false);
    }
  }, [applyRoomBody, inRoom, roomParam, scrollToBottom]);

  useEffect(() => {
    void load();
    if (!inRoom) return;
    const onCommunity = () => void load();
    window.addEventListener("shillops-community", onCommunity);
    return () => window.removeEventListener("shillops-community", onCommunity);
  }, [load, connected, inRoom]);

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
    const onProof = (message: Event) => {
      const event = (
        message as CustomEvent<{
          communityId?: string;
          postId?: string;
          you?: boolean;
          provedCount?: number;
          liveProvedCount?: number;
        }>
      ).detail;
      if (event?.communityId && event.communityId !== getStoredCommunityId()) return;
      setFocus((current) => {
        if (!current || (event?.postId && current.postId !== event.postId)) return current;
        return {
          ...current,
          youProved: event?.you ? true : current.youProved,
          provedCount: typeof event?.provedCount === "number" ? event.provedCount : current.provedCount,
          liveProvedCount:
            typeof event?.liveProvedCount === "number" ? event.liveProvedCount : current.liveProvedCount
        };
      });
    };
    window.addEventListener(PROOF_EVENT, onProof);
    return () => window.removeEventListener(PROOF_EVENT, onProof);
  }, []);

  useEffect(() => {
    if (!status || /connect|sign in|session expired|failed|could not/i.test(status)) return;
    const timer = window.setTimeout(() => setStatus(""), 6000);
    return () => window.clearTimeout(timer);
  }, [status]);

  useEffect(() => {
    if (!inRoom) {
      setMarket(null);
      return;
    }
    const ca = data?.community?.contractAddress;
    const chain = data?.community?.chainId || "solana";
    if (!ca) {
      setMarket(null);
      return;
    }
    let cancelled = false;
    const loadMarket = () => {
      if (document.visibilityState === "hidden") return;
      fetch(`${API_BASE}/price?contract=${encodeURIComponent(ca)}&chain=${encodeURIComponent(chain)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!cancelled && d) setMarket(d as MarketData);
        })
        .catch(() => {
          if (!cancelled) setMarket(null);
        });
    };
    loadMarket();
    const timer = window.setInterval(loadMarket, 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [data?.community?.contractAddress, data?.community?.chainId, inRoom]);

  useEffect(() => {
    if (!inRoom || !data?.member || !communityId) {
      setLive(false);
      return;
    }
    let chatAbort: AbortController | null = null;
    let feedSource: EventSource | null = null;
    let pollTimer: number | undefined;
    let retryTimer: number | undefined;
    let retry = 0;
    let stopped = false;

    const scheduleChatRetry = () => {
      if (stopped) return;
      setLive(false);
      retry += 1;
      const delay = Math.min(15_000, 1000 * 2 ** Math.min(retry, 4));
      if (retryTimer) window.clearTimeout(retryTimer);
      retryTimer = window.setTimeout(() => {
        void connectChat();
      }, delay);
    };

    const connectChat = async () => {
      if (stopped) return;
      chatAbort?.abort();
      const controller = new AbortController();
      chatAbort = controller;
      try {
        // EventSource cannot send the Bearer token, so read the stream with fetch.
        const res = await fetch(`${API_BASE}/communities/${communityId}/chat/live`, {
          headers: authHeaders(),
          cache: "no-store",
          signal: controller.signal
        });
        if (!res.ok || !res.body) {
          scheduleChatRetry();
          return;
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (!stopped) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const chunks = buffer.split("\n\n");
          buffer = chunks.pop() ?? "";
          for (const chunk of chunks) {
            const event = /^event:\s*(.*)$/m.exec(chunk)?.[1]?.trim();
            const data = chunk
              .split("\n")
              .filter((line) => line.startsWith("data:"))
              .map((line) => line.slice(5).trim())
              .join("\n");
            if (event === "hello") {
              retry = 0;
              setLive(true);
            }
            if (event === "chat_deleted" && data) {
              try {
                const payload = JSON.parse(data) as { messageId?: string };
                if (!payload.messageId) continue;
                seenIds.current.delete(payload.messageId);
                setData((current) =>
                  current
                    ? { ...current, messages: current.messages.filter((msg) => msg.id !== payload.messageId) }
                    : current
                );
              } catch {
                /* ignore a bad live payload */
              }
              continue;
            }
            if (event !== "chat" || !data) continue;
            try {
              const payload = JSON.parse(data) as { message?: ChatMessage };
              const msg = payload.message ? markOwnMessages([payload.message])[0] : undefined;
              if (!msg?.id || seenIds.current.has(msg.id)) continue;
              seenIds.current.add(msg.id);
              setData((current) =>
                current ? { ...current, messages: [...current.messages, msg].slice(-200) } : current
              );
              requestAnimationFrame(scrollToBottom);
            } catch {
              /* ignore a bad live payload */
            }
          }
        }
        if (!stopped && !controller.signal.aborted) scheduleChatRetry();
      } catch {
        if (!stopped && !controller.signal.aborted) scheduleChatRetry();
      }
    };
    void connectChat();

    try {
      feedSource = new EventSource(`${API_BASE}/communities/${communityId}/feed/live`, {
        withCredentials: true
      });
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
      feedSource.addEventListener("buy", (ev) => {
        try {
          const payload = JSON.parse((ev as MessageEvent).data) as { buy?: BuyTapeItem };
          if (!payload.buy?.id) return;
          setLiveBuys((prev) => [payload.buy!, ...prev].slice(0, 24));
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
            for (const raw of body.messages ?? []) {
              const msg = markOwnMessages([raw])[0];
              if (seenIds.current.has(msg.id)) continue;
              seenIds.current.add(msg.id);
              next.push(msg);
            }
            return {
              ...current,
              community: {
                ...current.community,
                roomNote: body.community?.roomNote ?? current.community.roomNote
              },
              you: body.you ?? current.you,
              messages: next.slice(-200),
              memberCount: body.memberCount ?? current.memberCount,
              members: body.members ?? current.members,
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
      stopped = true;
      chatAbort?.abort();
      feedSource?.close();
      if (pollTimer) window.clearInterval(pollTimer);
      if (retryTimer) window.clearTimeout(retryTimer);
    };
  }, [communityId, data?.member, inRoom, scrollToBottom]);

  function openRoom(id: string) {
    setCommunityId(id);
    setStatus("");
    router.push(`/app/chat?enter=1&c=${encodeURIComponent(id)}`);
  }

  function backToList() {
    setData(null);
    setFocus(null);
    setRaidTargets([]);
    setMarket(null);
    setDraft("");
    setStatus("");
    setLive(false);
    router.push("/app/chat");
  }

  async function leaveRoom() {
    if (!communityId) return;
    setStatus("Leaving this room…");
    const res = await fetch(`${API_BASE}/communities/${communityId}/leave`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({})
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setStatus(body.error || "Could not leave this room.");
      return;
    }
    if (getStoredCommunityId("") === communityId) clearStoredCommunity();
    backToList();
  }

  async function saveRoomNote(note: string) {
    if (!communityId) return;
    const res = await fetch(`${API_BASE}/communities/${communityId}/room-note`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ note })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setStatus(body.error || "Could not save the room note.");
      return;
    }
    setData((current) =>
      current
        ? { ...current, community: { ...current.community, roomNote: body.roomNote ?? null } }
        : current
    );
    setStatus(body.roomNote ? "Room note saved." : "Room note cleared.");
  }

  async function join() {
    if (!connected) {
      setStatus("Connect a wallet and sign in first.");
      return;
    }
    if (needsRoomName()) {
      setAskName(true);
      return;
    }
    const id = communityId || getStoredCommunityId("");
    setJoining(true);
    const res = await fetch(`${API_BASE}/communities/${id}/join`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        wallet: getStoredWallet(),
        displayName: needsRoomName() ? undefined : getStoredDisplayName()
      })
    });
    const body = await res.json().catch(() => ({}));
    setJoining(false);
    if (!res.ok) {
      setStatus(body.error || "Could not join.");
      return;
    }
    setStatus("Joined.");
    await load();
  }

  async function send() {
    const text = draft.trim();
    if (!text || !data?.member) return;

    // Pasting an X status URL in chat starts (or retargets) the room raid.
    const xUrl = extractXStatusUrl(text);
    const looksLikeOnlyLink = Boolean(xUrl && text.replace(xUrl, "").trim().length < 8);
    if (xUrl && looksLikeOnlyLink && (!focus || canSteer)) {
      setBusy(true);
      const raid = await startRaidFromXUrl({ communityId, raw: text, enroll: true });
      setBusy(false);
      if (raid.focus) setFocus(raid.focus);
      if (!raid.ok) {
        setStatus(raid.error || "Could not start a raid from that X link.");
        return;
      }
      setDraft("");
      setStatus(
        raid.enrolled
          ? "Raid live from your X link — reply on X, then paste YOUR reply URL under Raids."
          : raid.error || "Raid live from your X link — tap Join raid."
      );
      // Still post the link into chat so the room sees what was raided.
    }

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
    const msg = body.message ? markOwnMessages([body.message as ChatMessage])[0] : undefined;
    if (msg?.id && !seenIds.current.has(msg.id)) {
      seenIds.current.add(msg.id);
      setData((current) =>
        current ? { ...current, messages: [...current.messages, msg].slice(-200) } : current
      );
    }
    setDraft("");
    if (!xUrl || !looksLikeOnlyLink) setStatus("");
    requestAnimationFrame(scrollToBottom);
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

  async function loadEarlier() {
    const oldest = data?.messages[0]?.createdAt;
    if (!communityId || !oldest) return;
    const res = await fetch(
      `${API_BASE}/communities/${communityId}/chat?limit=50&before=${encodeURIComponent(oldest)}`,
      { cache: "no-store", headers: authHeaders() }
    );
    const body = (await res.json().catch(() => null)) as RoomResponse | null;
    if (!res.ok || !body?.messages) {
      setStatus(body?.note || "Could not load earlier messages.");
      return;
    }
    const older = markOwnMessages(body.messages).filter((msg) => !seenIds.current.has(msg.id));
    for (const msg of older) seenIds.current.add(msg.id);
    setData((current) =>
      current ? { ...current, messages: [...older, ...current.messages], hasMore: Boolean(body.hasMore) } : current
    );
  }

  async function moderate(path: string, method: "POST" | "DELETE", body?: Record<string, unknown>) {
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: authHeaders(),
      body: body ? JSON.stringify(body) : undefined
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      setStatus(payload.error || "Could not update the room.");
      return false;
    }
    return true;
  }

  async function claimLead() {
    if (!communityId) return;
    const ok = await moderate(`/communities/${communityId}/lead/claim`, "POST", {});
    if (!ok) return;
    setStatus("You are the CTO lead for this mint.");
    await load();
  }

  async function resignLead() {
    if (!communityId) return;
    const ok = await moderate(`/communities/${communityId}/lead/resign`, "POST", {});
    if (!ok) return;
    setStatus("You resigned the CTO seat.");
    await load();
  }

  async function joinRaidFromBubble(msg: ChatMessage) {
    const postId = typeof msg.meta?.postId === "string" ? msg.meta.postId : "";
    if (!communityId || !postId) return;
    setBubbleRaidBusy(msg.id);
    const result = await runShill({ communityId, postId });
    setBubbleRaidBusy(null);
    if (!result.ok) {
      setStatus(result.error || "Could not claim this raid.");
      if (result.focus) setFocus(result.focus);
      return;
    }
    if (result.focus) {
      setFocus({ ...result.focus, youShilled: true });
    } else if (focus?.postId === postId) {
      setFocus({ ...focus, youShilled: true });
    }
    setStatus(
      result.alreadyShilled
        ? "Already shilled — paste YOUR reply URL on the raid pin."
        : "Talk track copied. Reply on X, then paste YOUR reply URL on the raid pin."
    );
  }

  if (!inRoom) {
    return (
      <main className="container chat-page room-page room-page-lobby">
        <RoomJoinedList connected={connected} onOpenRoom={openRoom} />
      </main>
    );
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
      <div className="room-back-row">
        <button type="button" className="btn secondary btn-compact" onClick={backToList}>
          ← Rooms
        </button>
      </div>

      {roomLoading && !data ? <div className="cl-loading">Loading room…</div> : null}

      {!roomLoading && !data ? (
        <div className="card" style={{ marginTop: 4 }}>
          <EmptyState
            icon="◇"
            title={status || "Pick a community"}
            description="Choose a room from your joined list, or find a coin on Home."
            actionHref="/app/chat"
            actionLabel="← Your rooms"
          />
          {!connected ? (
            <div style={{ marginTop: 12 }}>
              <ConnectWalletButton />
            </div>
          ) : null}
        </div>
      ) : null}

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
                {typeof data.memberCount === "number" && (
                  <span className="badge">{data.memberCount} {data.memberCount === 1 ? "member" : "members"}</span>
                )}
                {focusLive && <span className="badge paid">Raid live</span>}
                {data.member && live && <span className="badge ok">Live</span>}
              </div>
              {ca ? (
                <p className="room-ca muted" title={ca}>
                  {chainId ? `${chainId} · ` : ""}
                  {ca.length > 16 ? `${ca.slice(0, 6)}…${ca.slice(-4)}` : ca}
                </p>
              ) : null}
            </div>
          </div>

          <div className="room-market-track" aria-label="Market">
            {market ? (
              <>
                <div className="room-market-cell">
                  <span className="room-market-label">Price</span>
                  <strong className="room-market-value">
                    ${parseFloat(market.priceUsd) > 0 ? Number(market.priceUsd).toPrecision(4) : "—"}
                  </strong>
                </div>
                <div className="room-market-cell">
                  <span className="room-market-label">24h</span>
                  <strong className={`room-market-value room-chg ${up ? "up" : "down"}`}>
                    {up ? "▲" : "▼"} {Math.abs(market.priceChange24h).toFixed(2)}%
                  </strong>
                </div>
                <div className="room-market-cell">
                  <span className="room-market-label">Liq</span>
                  <strong className="room-market-value">{formatCompact(parseFloat(market.liquidity))}</strong>
                </div>
                <div className="room-market-cell">
                  <span className="room-market-label">Vol</span>
                  <strong className="room-market-value">{formatCompact(parseFloat(market.volume24h))}</strong>
                </div>
                {market.fdv && parseFloat(market.fdv) > 0 ? (
                  <div className="room-market-cell">
                    <span className="room-market-label">FDV</span>
                    <strong className="room-market-value">{formatCompact(parseFloat(market.fdv))}</strong>
                  </div>
                ) : null}
              </>
            ) : (
              <p className="muted room-market-empty">{ca ? "Loading market…" : "No contract bound yet"}</p>
            )}
          </div>

          {(chainId && ca) || dexHref ? (
            <nav className="room-ext-links" aria-label="External links">
              {chainId && ca && (
                <Link className="room-ext-link" href={`/c/${chainId}/${ca}`}>
                  Coin hub →
                </Link>
              )}
              {dexHref && (
                <a className="room-ext-link" href={dexHref} target="_blank" rel="noreferrer">
                  Dex chart ↗
                </a>
              )}
            </nav>
          ) : null}
        </section>
      )}

      {!connected && communityId && data && (
        <div className="card room-join-card">
          <p className="muted" style={{ margin: 0 }}>
            Connect to join ${data.community.ticker} chat + raids.
          </p>
          <ConnectWalletButton />
        </div>
      )}

      {connected && data && !data.member && (
        <div className="card room-join-card">
          {askName ? (
            <JoinNameCard
              ticker={data.community.ticker}
              onReady={() => {
                setAskName(false);
                void join();
              }}
            />
          ) : (
            <button className="btn" type="button" disabled={joining} onClick={() => void join()}>
              {joining ? "Joining…" : `Join $${data.community.ticker}`}
            </button>
          )}
        </div>
      )}

      {data?.community?.roomNote ? (
        <p className="room-note card">{data.community.roomNote}</p>
      ) : null}

      {data?.member && data.lead?.vacant ? (
        <div className="card room-join-card">
          <p className="muted" style={{ margin: 0 }}>
            The CTO seat is open{data.lead.reason === "inactive" ? " because the last lead went inactive" : ""}.
          </p>
          <button className="btn" type="button" onClick={() => void claimLead()}>
            Claim CTO
          </button>
        </div>
      ) : null}

      {data?.member && data.you?.isLead ? (
        <RoomNoteEditor
          initial={data.community.roomNote || ""}
          onSave={(note) => void saveRoomNote(note)}
        />
      ) : null}

      {data?.member && data.you?.isLead ? (
        <RoomLeadTools
          communityId={communityId}
          pinMissionId={data.pinnedMissionId}
          talkTrack={data.talkTrack}
          xCommunityUrl={data.community.xCommunityUrl}
          openReports={data.openReports}
          onStatus={setStatus}
          onSaved={() => void load()}
        />
      ) : null}

      {data?.member && data.you?.isLead ? (
        <button className="btn secondary btn-compact" type="button" onClick={() => void resignLead()}>
          Resign CTO
        </button>
      ) : null}

      {data?.member && (
        <section className="card room-start-card" aria-label="Room members">
          {((data.memberCount ?? 0) <= 2 || data.messages.length === 0) && (
            <>
              <h2>Start this room</h2>
              <p className="muted">Invite people to ${data.community.ticker}, then paste an X post to start a raid.</p>
            </>
          )}
          <div className="row room-start-actions">
            <button
              type="button"
              className="btn secondary btn-compact"
              onClick={() => {
                const chain = data.community.chainId;
                const address = data.community.contractAddress;
                const href = chain && address
                  ? `${window.location.origin}/c/${chain}/${address}`
                  : window.location.href;
                void navigator.clipboard.writeText(href).then(() => {
                  setInviteCopied(true);
                  window.setTimeout(() => setInviteCopied(false), 1600);
                }).catch(() => setStatus("Could not copy the invite link."));
              }}
            >
              {inviteCopied ? "Invite copied" : "Copy invite link"}
            </button>
            {data.community.chainId && data.community.contractAddress ? (
              <Link className="btn secondary btn-compact" href={`/c/${data.community.chainId}/${data.community.contractAddress}`}>
                Coin hub
              </Link>
            ) : null}
            <button type="button" className="btn secondary btn-compact" onClick={() => void leaveRoom()}>
              Leave room
            </button>
          </div>
          {(data.members?.length ?? 0) > 0 && (
            <ul className="room-roster">
              {data.members?.map((member) => (
                <li key={member.wallet}>
                  {member.displayName || (member.xHandle ? `@${member.xHandle}` : shortAddress(member.wallet))}
                  {member.role === "lead" ? <span className="muted"> · CTO</span> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Idle: buy tape + full Raids above chat. Live: sticky pin first so Join stays in viewport. */}
      {data?.member && !focusLive && communityId && (
        <RoomBuyTicker
          communityId={communityId}
          ticker={data.community.ticker}
          liveBuys={liveBuys}
          buyAlerts={data.buyAlerts}
        />
      )}

      {data?.member && !focusLive && (
        <RoomRaidPanel
          communityId={communityId}
          focus={focus}
          canSteer={canSteer}
          targets={raidTargets}
          weekKey={weekKey}
          recentPosts={posts}
          postBusy={postBusy}
          onRaidPost={(post) => void raidPost(post)}
          onFocusChange={setFocus}
          onStatus={setStatus}
          status={status}
        />
      )}

      {data?.member && focus && (
        <RoomRaidStrip
          sticky
          communityId={communityId}
          focus={focus}
          onFocusChange={setFocus}
          onStatus={setStatus}
          status={status}
        />
      )}

      {data?.member && (
        <section className="chat-shell room-chat" aria-label="Community chat">
          <div className="chat-stream">
            {data.hasMore ? (
              <button className="btn secondary btn-compact" type="button" onClick={() => void loadEarlier()}>
                Load earlier messages
              </button>
            ) : null}
            {data.messages.length === 0 && (
              <p className="muted chat-empty">
                No messages yet — say gm. Or paste an X post to start a ${data.community.ticker} raid.
              </p>
            )}
            {data.messages.map((msg) => {
              const txHref = msg.kind === "BUY" ? solscanTxUrl(msg.meta?.txSig) : null;
              const raidHref =
                msg.kind === "RAID" && typeof msg.meta?.url === "string" ? msg.meta.url : null;
              const raidEvent = typeof msg.meta?.event === "string" ? msg.meta.event : "";
              const raidPostId = typeof msg.meta?.postId === "string" ? msg.meta.postId : "";
              const showJoinRaid =
                msg.kind === "RAID" &&
                raidEvent === "raid_started" &&
                Boolean(raidPostId) &&
                focus?.postId === raidPostId;
              const joinLabel =
                showJoinRaid && focus?.postId === raidPostId && focus.youShilled
                  ? "Shill again"
                  : "Join raid";
              const showActions = Boolean(txHref || raidHref || showJoinRaid);
              return (
                <article key={msg.id} className={bubbleClass(msg)}>
                  <div className="chat-bubble-meta">
                    <strong>{labelFor(msg.user, msg.you, msg.kind)}</strong>
                    <span className="muted">{timeLabel(msg.createdAt)}</span>
                  </div>
                  <p className="chat-bubble-body">{msg.body}</p>
                  {msg.kind === "USER" && !msg.you && msg.user?.wallet ? (
                    <div className="chat-bubble-actions">
                      <button
                        type="button"
                        className="chat-bubble-action chat-bubble-action-btn"
                        onClick={() =>
                          void moderate(`/communities/${communityId}/chat/${msg.id}/report`, "POST", {
                            reason: "Reported from the room"
                          }).then((ok) => {
                            if (ok) setStatus("Reported to the CTO lead.");
                          })
                        }
                      >
                        Report
                      </button>
                      {data.you?.isLead ? (
                        <>
                          <button
                            type="button"
                            className="chat-bubble-action chat-bubble-action-btn"
                            onClick={() =>
                              void moderate(`/communities/${communityId}/chat/${msg.id}`, "DELETE").then((ok) => {
                                if (!ok) return;
                                setData((current) =>
                                  current
                                    ? { ...current, messages: current.messages.filter((row) => row.id !== msg.id) }
                                    : current
                                );
                              })
                            }
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            className="chat-bubble-action chat-bubble-action-btn"
                            onClick={() =>
                              void moderate(
                                `/communities/${communityId}/members/${encodeURIComponent(msg.user!.wallet)}/mute`,
                                "POST",
                                { hours: 8 }
                              ).then((ok) => {
                                if (ok) setStatus("Muted for 8 hours.");
                              })
                            }
                          >
                            Mute 8h
                          </button>
                          <button
                            type="button"
                            className="chat-bubble-action chat-bubble-action-btn"
                            onClick={() =>
                              void moderate(
                                `/communities/${communityId}/members/${encodeURIComponent(msg.user!.wallet)}/remove`,
                                "POST",
                                {}
                              ).then((ok) => {
                                if (ok) {
                                  setStatus("Removed from the room.");
                                  void load();
                                }
                              })
                            }
                          >
                            Remove
                          </button>
                        </>
                      ) : null}
                    </div>
                  ) : null}
                  {showActions && (
                    <div className="chat-bubble-actions">
                      {showJoinRaid && (
                        <button
                          type="button"
                          className="chat-bubble-action chat-bubble-action-btn"
                          disabled={bubbleRaidBusy === msg.id}
                          onClick={() => void joinRaidFromBubble(msg)}
                        >
                          {bubbleRaidBusy === msg.id ? "…" : joinLabel}
                        </button>
                      )}
                      {txHref && (
                        <a className="chat-bubble-action" href={txHref} target="_blank" rel="noreferrer">
                          View tx ↗
                        </a>
                      )}
                      {raidHref && (
                        <a className="chat-bubble-action" href={raidHref} target="_blank" rel="noreferrer">
                          Open X ↗
                        </a>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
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

      {/* Live declutter: tape + steer options sit below chat so pin + stream own the first viewport. */}
      {data?.member && focusLive && communityId && (
        <RoomBuyTicker
          communityId={communityId}
          ticker={data.community.ticker}
          liveBuys={liveBuys}
          buyAlerts={data.buyAlerts}
          collapsed
        />
      )}

      {data?.member && focusLive && (
        <RoomRaidPanel
          communityId={communityId}
          focus={focus}
          canSteer={canSteer}
          targets={raidTargets}
          weekKey={weekKey}
          recentPosts={posts}
          postBusy={postBusy}
          onRaidPost={(post) => void raidPost(post)}
          onFocusChange={setFocus}
          onStatus={setStatus}
          status=""
        />
      )}

      {data?.member && (
        <RoomShillTrack
          communityId={communityId}
          connected={connected}
          onStatus={setStatus}
        />
      )}

      {data?.member && !focusLive && posts.length > 0 && (
        <details className="room-posts-section" aria-label="Recent X activity">
          <summary>
            Recent on X · {posts.length}
          </summary>
          <div className="room-posts-list">
            {posts.map((post) => (
              <article key={post.id} className="room-x-post">
                <div className="room-x-meta">
                  <span className="badge">{kindLabel(post.kind)}</span>
                  <strong>@{post.authorHandle}</strong>
                </div>
                {post.text ? <p className="room-x-body">{post.text.slice(0, 180)}</p> : null}
                <div className="row">
                  <button
                    type="button"
                    className="btn btn-compact"
                    disabled={postBusy === post.id}
                    onClick={() => void raidPost(post)}
                  >
                    {postBusy === post.id ? "…" : "Raid"}
                  </button>
                  <a className="btn secondary btn-compact" href={post.url} target="_blank" rel="noreferrer">
                    Open
                  </a>
                </div>
              </article>
            ))}
          </div>
        </details>
      )}

      {/* Status for lobby / non-member flows; in-room status lives in Raids. */}
      {status && data && !data.member ? <p className="muted room-status">{status}</p> : null}
    </main>
  );
}

export default function CommunityRoomPage() {
  return (
    <Suspense
      fallback={
        <main className="container chat-page room-page room-page-lobby">
          <div className="cl-loading">Loading rooms…</div>
        </main>
      }
    >
      <CommunityRoomInner />
    </Suspense>
  );
}
