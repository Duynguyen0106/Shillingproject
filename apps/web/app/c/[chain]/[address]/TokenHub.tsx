"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { API_BASE } from "../../../../lib/config";
import JoinNameCard, { needsRoomName } from "../../../JoinNameCard";
import { ROOM_ENTER_HREF, clearStoredCommunity, getStoredCommunityId, storeCommunity } from "../../../../lib/community";
import { formatRemaining } from "../../../../lib/missionTime";
import { SESSION_READY_EVENT, authHeaders, getStoredDisplayName, getStoredWallet, handleAuthFailure, shortAddress } from "../../../../lib/session";
import { useConnectedWallet } from "../../../../lib/useConnectedWallet";
import { openConnectWallet } from "../../../ConnectWalletButton";
import FocusRaidCard from "../../../FocusRaidCard";
import CoinIntel from "./CoinIntel";
import type { FocusRaid } from "../../../../lib/shillAction";

type TrustReport = {
  level: "ok" | "caution" | "high-risk";
  reasons: string[];
};

type TokenProof = {
  paidProfile: boolean;
  communityTakeover: boolean;
  ads: boolean;
};

type Listing = {
  chainId: string;
  address: string;
  name: string;
  symbol: string;
  liquidityUsd: number;
};

type LeadSeat = {
  vacant: boolean;
  reason: "occupied" | "resigned" | "inactive";
  wallet: string | null;
  displayName: string | null;
  lastActiveAt: string | null;
  remainingMs: number | null;
};

type Membership = {
  role: string;
  isLead: boolean;
};

type Mission = {
  id: string;
  title: string;
  description: string;
  priority: string;
  remainingMs?: number | null;
  claimsCount?: number;
};

type LookupResponse = {
  token: {
    chainId: string;
    address: string;
    name: string;
    symbol: string;
    priceUsd: string | null;
    liquidityUsd: number;
    volume24hUsd?: number;
    fdvUsd?: number | null;
    marketCapUsd?: number | null;
    priceChange5m?: number | null;
    priceChange1h?: number | null;
    priceChange6h?: number | null;
    priceChange24h?: number | null;
    volume5mUsd?: number | null;
    volume1hUsd?: number | null;
    volume6hUsd?: number | null;
    buys1h?: number | null;
    sells1h?: number | null;
    buys24h?: number | null;
    sells24h?: number | null;
    pairCreatedAt?: number | null;
    dexUrl: string;
    chartUrl?: string | null;
    imageUrl: string | null;
    pairAddress?: string | null;
    dexId?: string | null;
    websites?: string[];
    socials?: { type: string; url: string }[];
  } | null;
  listings?: Listing[];
  proof?: TokenProof | null;
  trust?: TrustReport | null;
  community: {
    id: string;
    name: string;
    ticker: string;
    chainId?: string | null;
    contractAddress?: string | null;
    dexUrl?: string | null;
    description?: string | null;
    roomNote?: string | null;
    xCommunityUrl?: string | null;
    xCommunityId?: string | null;
    memberCount?: number;
  } | null;
  lead?: LeadSeat | null;
  you?: Membership | null;
  members?: Array<{
    wallet: string;
    displayName?: string | null;
    xHandle?: string | null;
    role?: string;
  }>;
  focus?: FocusRaid | null;
  ambiguous?: boolean;
  warning?: string;
};

function RoomNoteForm({
  initial,
  busy,
  onSave
}: {
  initial: string;
  busy: boolean;
  onSave: (note: string) => void;
}) {
  const [note, setNote] = useState(initial);
  useEffect(() => {
    setNote(initial);
  }, [initial]);
  return (
    <div className="coin-hub-room-note-form">
      <label>
        Room note
        <input
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={280}
          placeholder="One note for this room"
        />
      </label>
      <button type="button" className="btn secondary btn-compact" disabled={busy} onClick={() => onSave(note)}>
        Save note
      </button>
    </div>
  );
}

function pairAge(createdAt?: number | null): string | null {
  if (!createdAt) return null;
  const hours = Math.floor((Date.now() - createdAt) / 3_600_000);
  if (hours < 24) return `${hours}h old`;
  const days = Math.floor(hours / 24);
  return `${days}d old`;
}

function formatUsd(n: number | null | undefined, digits = 0): string {
  if (n == null || Number.isNaN(n)) return "—";
  if (Math.abs(n) >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(1)}B`;
  if (Math.abs(n) >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toLocaleString(undefined, { maximumFractionDigits: digits })}`;
}

function formatPrice(raw: string | null | undefined): string {
  if (!raw) return "—";
  const n = Number(raw);
  if (!Number.isFinite(n)) return raw;
  if (n >= 1000) return `$${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  if (n >= 1) return `$${n.toFixed(4)}`;
  if (n >= 0.0001) return `$${n.toFixed(6)}`;
  return `$${n.toExponential(2)}`;
}

function changeLabel(value: number | null | undefined): string {
  if (typeof value !== "number" || Number.isNaN(value)) return "—";
  return `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function formatCompactCount(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}K`;
  return n.toLocaleString();
}

function countWord(n: number | null | undefined, singular: string, plural: string): string {
  const label = formatCompactCount(n);
  return `${label} ${n === 1 ? singular : plural}`;
}

function trustLabel(level: TrustReport["level"]): string {
  if (level === "high-risk") return "High risk";
  if (level === "caution") return "Caution";
  return "OK";
}

function socialLabel(type: string): string {
  const t = type.trim().toLowerCase();
  if (t === "twitter" || t === "x") return "X";
  if (t === "telegram") return "Telegram";
  if (t === "discord") return "Discord";
  if (!t) return "Link";
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export default function TokenHub({ chain, address }: { chain: string; address: string }) {
  const { connected, wallet } = useConnectedWallet();
  const [data, setData] = useState<LookupResponse | null>(null);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [status, setStatus] = useState("Loading mint…");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [xUrl, setXUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [loadKind, setLoadKind] = useState<"ok" | "missing" | "unavailable">("ok");
  const [reloadKey, setReloadKey] = useState(0);
  const pendingJoin = useRef(false);
  const [askName, setAskName] = useState(false);
  const nameCardRef = useRef<HTMLDivElement | null>(null);
  const loadedToken = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setStatus("Loading mint…");
    setLoadKind("ok");
    const walletQs = getStoredWallet() ? `&wallet=${encodeURIComponent(getStoredWallet())}` : "";
    try {
      const res = await fetch(
        `${API_BASE}/tokens/lookup?chain=${encodeURIComponent(chain)}&address=${encodeURIComponent(address)}${walletQs}`,
        { headers: authHeaders(), cache: "no-store" }
      );
      if (res.status === 404) {
        setLoading(false);
        if (loadedToken.current) {
          setLoadKind("ok");
          setStatus("");
          return;
        }
        setData(null);
        setLoadKind("missing");
        setStatus("This contract isn’t on DexScreener. Check the chain and address, then retry.");
        return;
      }
      if (!res.ok) {
        setLoading(false);
        if (loadedToken.current) {
          setLoadKind("ok");
          setStatus("");
          return;
        }
        setData(null);
        setLoadKind("unavailable");
        setStatus("Couldn’t load this mint right now. DexScreener may be busy — retry in a moment.");
        return;
      }
      const body = (await res.json()) as LookupResponse;
      loadedToken.current = Boolean(body.token);
      setData(body);
      setLoadKind("ok");
      if (body.community?.xCommunityUrl) setXUrl(body.community.xCommunityUrl);
      // Only persist the room when this wallet is already a member — browsing a hub
      // must not hijack the stored community for the Room tab.
      if (body.community && body.you) {
        storeCommunity({
          id: body.community.id,
          name: body.community.name,
          ticker: body.community.ticker,
          chainId: body.community.chainId,
          contractAddress: body.community.contractAddress,
          dexUrl: body.community.dexUrl
        });
      }
      setLoading(false);
      setStatus("");
    } catch {
      setLoading(false);
      if (loadedToken.current) {
        setLoadKind("ok");
        setStatus("");
        return;
      }
      setData(null);
      setLoadKind("unavailable");
      setStatus("Network error loading this mint. Check your connection and retry.");
    }
  }, [chain, address, wallet]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  useEffect(() => {
    const onReady = () => void load();
    window.addEventListener(SESSION_READY_EVENT, onReady);
    return () => window.removeEventListener(SESSION_READY_EVENT, onReady);
  }, [load]);

  useEffect(() => {
    const communityId = data?.community?.id;
    if (!communityId) {
      setMissions([]);
      return;
    }
    const loadMissions = async () => {
      const res = await fetch(`${API_BASE}/communities/${communityId}/missions?status=active`);
      if (!res.ok) return;
      const body = (await res.json()) as Mission[];
      setMissions(Array.isArray(body) ? body : []);
    };
    void loadMissions();
  }, [data?.community?.id]);

  async function bindCommunity() {
    const activeWallet = wallet || getStoredWallet();
    if (!activeWallet) {
      pendingJoin.current = true;
      setStatus("Connect a wallet to join this community.");
      openConnectWallet();
      return;
    }
    if (needsRoomName()) {
      setAskName(true);
      setStatus("Choose the name this room will see.");
      return;
    }
    setBusy(true);
    setStatus("Joining community…");
    const res = await fetch(`${API_BASE}/communities/from-token`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        chainId: chain,
        contractAddress: address,
        wallet: activeWallet,
        displayName: getStoredDisplayName()
      })
    });
    if (res.status === 401) {
      handleAuthFailure();
      setStatus("Session expired — connect your wallet again.");
      setBusy(false);
      openConnectWallet();
      return;
    }
    if (!res.ok) {
      setStatus("Could not join the community. Connect and try again.");
      setBusy(false);
      return;
    }
    const body = await res.json();
    storeCommunity({
      id: body.community.id,
      name: body.community.name,
      ticker: body.community.ticker,
      chainId: body.community.chainId,
      contractAddress: body.community.contractAddress,
      dexUrl: body.community.dexUrl
    });
    setData((current) => ({
      token: current?.token ?? body.token,
      community: { ...body.community, memberCount: body.community.memberCount ?? 1 },
      warning: current?.warning,
      trust: current?.trust,
      listings: current?.listings,
      proof: current?.proof,
      lead: body.lead ?? current?.lead,
      you: body.you ?? current?.you
    }));
    setStatus(body.created ? "Community created — opening the room." : "Joined — opening the room.");
    setBusy(false);
    window.setTimeout(() => {
      const id = body.community?.id;
      window.location.href = id
        ? `/app/chat?enter=1&c=${encodeURIComponent(id)}`
        : "/app/chat?enter=1";
    }, 400);
  }

  useEffect(() => {
    if (!askName) return;
    nameCardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [askName]);

  useEffect(() => {
    if (!connected || !pendingJoin.current) return;
    pendingJoin.current = false;
    void bindCommunity();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- resume join once after connect
  }, [connected, wallet]);

  async function claimLead() {
    const communityId = data?.community?.id;
    if (!wallet || !communityId) {
      setStatus("Connect a wallet first.");
      return;
    }
    setBusy(true);
    setStatus("Claiming the CTO lead seat…");
    const res = await fetch(`${API_BASE}/communities/${communityId}/lead/claim`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ wallet: getStoredWallet() })
    });
    const body = await res.json().catch(() => ({}));
    if (res.status === 401) {
      handleAuthFailure();
      setStatus("Session expired — connect your wallet again.");
      setBusy(false);
      return;
    }
    if (res.status === 409) {
      setStatus(body.error || "An active CTO already holds this mint.");
      if (body.lead) setData((current) => (current ? { ...current, lead: body.lead } : current));
      setBusy(false);
      return;
    }
    if (!res.ok) {
      setStatus(body.error || "Could not claim lead.");
      setBusy(false);
      return;
    }
    setData((current) => (current ? { ...current, lead: body.lead, you: body.you } : current));
    setStatus("You are the CTO lead for this mint.");
    setBusy(false);
  }

  async function resignLead() {
    const communityId = data?.community?.id;
    if (!wallet || !communityId) return;
    setBusy(true);
    setStatus("Resigning CTO lead…");
    const res = await fetch(`${API_BASE}/communities/${communityId}/lead/resign`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ wallet: getStoredWallet() })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setStatus(body.error || "Could not resign.");
      setBusy(false);
      return;
    }
    setData((current) => (current ? { ...current, lead: body.lead, you: body.you } : current));
    setStatus("You resigned. Another joined wallet can claim CTO on this mint.");
    setBusy(false);
  }

  async function leaveCommunity() {
    const communityId = data?.community?.id;
    if (!wallet || !communityId) return;
    setBusy(true);
    setStatus("Leaving this room…");
    const res = await fetch(`${API_BASE}/communities/${communityId}/leave`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({})
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setStatus(body.error || "Could not leave this room.");
      setBusy(false);
      return;
    }
    if (getStoredCommunityId("") === communityId) clearStoredCommunity();
    setBusy(false);
    setStatus("You left this room.");
    setReloadKey((key) => key + 1);
  }

  async function saveRoomNote(note: string) {
    const communityId = data?.community?.id;
    if (!wallet || !communityId) return;
    setBusy(true);
    const res = await fetch(`${API_BASE}/communities/${communityId}/room-note`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ note })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setStatus(body.error || "Could not save the room note.");
      setBusy(false);
      return;
    }
    setData((current) =>
      current?.community
        ? { ...current, community: { ...current.community, roomNote: body.roomNote ?? null } }
        : current
    );
    setStatus(body.roomNote ? "Room note saved." : "Room note cleared.");
    setBusy(false);
  }

  async function bindXCommunity() {
    const communityId = data?.community?.id;
    if (!wallet || !communityId) {
      setStatus("Connect as CTO lead first.");
      return;
    }
    setBusy(true);
    setStatus("Linking X Community…");
    const res = await fetch(`${API_BASE}/communities/${communityId}/x-community`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ url: xUrl, wallet: getStoredWallet() })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setStatus(body.error || "Could not bind that X Community.");
      setBusy(false);
      return;
    }
    setData((current) =>
      current
        ? {
            ...current,
            community: {
              ...current.community!,
              xCommunityUrl: body.xCommunity?.url,
              xCommunityId: body.xCommunity?.id
            }
          }
        : current
    );
    setXUrl(body.xCommunity?.url || xUrl);
    setStatus("X Community linked. New missions can include a post-in-community task.");
    setBusy(false);
  }

  const token = data?.token;
  const community = data?.community;
  const trust = data?.trust;
  const proof = data?.proof;
  const lead = data?.lead;
  const you = data?.you;
  const otherChains = (data?.listings ?? []).filter((listing) => listing.chainId !== chain);
  const isYouLead = Boolean(
    you?.isLead || (wallet && lead?.wallet && wallet.toLowerCase() === lead.wallet.toLowerCase())
  );
  const isMember = Boolean(you);

  const change = token?.priceChange24h;
  const changeUp = typeof change === "number" ? change >= 0 : null;
  const age = token ? pairAge(token.pairCreatedAt) : null;
  const ticker = token?.symbol || community?.ticker || "";
  const roomHref = community?.id
    ? `${ROOM_ENTER_HREF}&c=${encodeURIComponent(community.id)}`
    : ROOM_ENTER_HREF;
  const mcapOrFdv = token?.marketCapUsd ?? token?.fdvUsd ?? null;
  const mcapLabel = token?.marketCapUsd != null ? "MCap" : "FDV";
  const shortCa =
    address.length > 12 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address;

  async function copyCa() {
    if (!token?.address) return;
    try {
      await navigator.clipboard.writeText(token.address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setStatus("Could not copy contract address.");
    }
  }

  function leadCopy(): string | null {
    if (!lead) return null;
    if (lead.reason === "occupied" && lead.wallet) {
      const seat =
        typeof lead.remainingMs === "number"
          ? ` · seat opens in ${formatRemaining(lead.remainingMs)} if quiet`
          : "";
      return `CTO lead: ${lead.displayName || shortAddress(lead.wallet)}${seat}`;
    }
    if (lead.reason === "inactive") return "CTO seat open — previous lead went quiet 48h.";
    return "No CTO lead — a joined wallet can claim the seat.";
  }

  return (
    <main className="container coin-hub">
      <div className="kicker">ShillBuff · mint hub</div>
      <h1>{loading && !token ? "…" : ticker ? `$${ticker}` : shortCa}</h1>
      <p className="muted coin-hub-sub">
        {token ? (
          <>
            {token.name}
            {" · "}
            {token.chainId}
            {token.dexId ? ` · ${token.dexId}` : ""}
            {age ? ` · ${age}` : ""}
          </>
        ) : loading ? (
          "Fetching DexScreener market data…"
        ) : loadKind === "unavailable" ? (
          "Market data is temporarily unavailable for this contract"
        ) : (
          "No DexScreener pair for this chain + contract"
        )}
      </p>

      {!loading && !token && (
        <div className="card coin-hub-missing" role="alert">
          <p className="muted" style={{ margin: 0 }}>
            {status || "Could not load this mint."}
          </p>
          <code className="ca-full coin-hub-missing-ca" title={address}>
            {chain} · {address}
          </code>
          <div className="row coin-hub-missing-actions">
            <button type="button" className="btn" onClick={() => setReloadKey((n) => n + 1)}>
              Retry
            </button>
            <Link className="btn secondary" href="/app/leaderboard">
              Back to trending
            </Link>
          </div>
        </div>
      )}

      {loading && !token && (
        <div className="card coin-hub-identity coin-hub-skeleton" aria-busy="true">
          <div className="coin-hub-skel-line wide" />
          <div className="coin-hub-skel-line" />
          <div className="coin-hub-skel-grid">
            <div className="coin-hub-skel-line" />
            <div className="coin-hub-skel-line" />
            <div className="coin-hub-skel-line" />
            <div className="coin-hub-skel-line" />
          </div>
        </div>
      )}

      {token && (
        <section className="card coin-hub-identity" aria-label="Mint market data">
          <div className="row coin-hub-identity-top">
            {token.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={token.imageUrl} alt="" width={56} height={56} className="coin-hub-logo" />
            ) : (
              <div className="coin-hub-logo coin-hub-logo-fallback" aria-hidden>
                $
              </div>
            )}
            <div className="coin-hub-identity-meta">
              <div className="row coin-hub-badges">
                <span className="badge">{token.chainId}</span>
                {proof?.communityTakeover && (
                  <span className="badge paid" title="DexScreener community takeover order">
                    Community takeover
                  </span>
                )}
                {proof?.paidProfile && (
                  <span className="badge ok" title="Paid DexScreener token profile">
                    Paid profile
                  </span>
                )}
                {proof?.ads && (
                  <span className="badge" title="Active DexScreener ads">
                    Ads
                  </span>
                )}
                {trust && (
                  <span
                    className={`badge ${trust.level === "high-risk" ? "high" : trust.level === "caution" ? "caution" : "ok"}`}
                    title={trust.reasons.slice(0, 3).join(" · ") || "Dex market signals"}
                  >
                    Trust: {trustLabel(trust.level)}
                  </span>
                )}
                {isMember ? <span className="badge ok">Joined</span> : null}
              </div>
              <div className="coin-hub-price-line">
                <strong className="coin-hub-price">{formatPrice(token.priceUsd)}</strong>
                {typeof change === "number" && (
                  <span className={changeUp ? "price-change up" : "price-change down"}>
                    {changeUp ? "▲" : "▼"} {Math.abs(change).toFixed(2)}%
                    <span className="muted coin-hub-chg-window"> 24h</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="coin-hub-stats" aria-label="Market stats">
            <div className="coin-hub-stat">
              <span className="muted">Liquidity</span>
              <strong>{formatUsd(token.liquidityUsd)}</strong>
            </div>
            <div className="coin-hub-stat">
              <span className="muted">Vol 24h</span>
              <strong>{formatUsd(token.volume24hUsd)}</strong>
            </div>
            <div className="coin-hub-stat">
              <span className="muted">{mcapLabel}</span>
              <strong>{formatUsd(mcapOrFdv ?? undefined)}</strong>
            </div>
            <div className="coin-hub-stat">
              <span className="muted">Buys / Sells 24h</span>
              <strong>
                {formatCompactCount(token.buys24h)} / {formatCompactCount(token.sells24h)}
              </strong>
            </div>
          </div>

          <div className="buff-window-row coin-hub-windows" aria-label="Price change windows">
            <div>
              <span className="muted">5m</span>
              <strong>{changeLabel(token.priceChange5m)}</strong>
            </div>
            <div>
              <span className="muted">1h</span>
              <strong>{changeLabel(token.priceChange1h)}</strong>
            </div>
            <div>
              <span className="muted">6h</span>
              <strong>{changeLabel(token.priceChange6h)}</strong>
            </div>
            <div>
              <span className="muted">24h</span>
              <strong>{changeLabel(token.priceChange24h)}</strong>
            </div>
          </div>
          <p className="muted coin-hub-hour-flow">
            Last hour {countWord(token.buys1h, "buy", "buys")} / {countWord(token.sells1h, "sell", "sells")}
            {typeof token.volume1hUsd === "number" ? ` · volume ${formatUsd(token.volume1hUsd)}` : ""}.
            These are transaction counts, not dollar net flow.
          </p>

          {trust && trust.level !== "ok" && trust.reasons[0] ? (
            <p className="coin-hub-trust-inline" role="status">
              {trust.reasons[0]}
            </p>
          ) : null}

          <div className="coin-hub-ca">
            <code className="ca-full" title={token.address}>
              {token.address}
            </code>
            <button type="button" className="btn secondary btn-compact" onClick={() => void copyCa()}>
              {copied ? "Copied" : "Copy CA"}
            </button>
          </div>

          <div className="row coin-hub-links">
            <a href={token.dexUrl} target="_blank" rel="noreferrer">
              DexScreener ↗
            </a>
            {(token.websites ?? []).slice(0, 2).map((url) => (
              <a key={url} href={url} target="_blank" rel="noreferrer">
                Website ↗
              </a>
            ))}
            {(token.socials ?? []).slice(0, 3).map((social) => (
              <a key={social.url} href={social.url} target="_blank" rel="noreferrer">
                {socialLabel(social.type)} ↗
              </a>
            ))}
          </div>

          <div className="coin-hub-join">
            {isMember ? (
              <Link className="btn coin-hub-join-btn" href={roomHref}>
                Open room
              </Link>
            ) : (
              <button
                type="button"
                className="btn coin-hub-join-btn"
                disabled={busy}
                onClick={() => void bindCommunity()}
              >
                {busy ? "Joining…" : community ? "Join community" : "Start room"}
              </button>
            )}
            {askName ? (
              <div ref={nameCardRef}>
                <JoinNameCard
                  ticker={ticker || "this coin"}
                  onReady={() => {
                    setAskName(false);
                    void bindCommunity();
                  }}
                />
              </div>
            ) : null}
            <p className="muted coin-hub-join-hint">
              {isMember
                ? "You’re in — open the room for chat and raids."
                : connected
                  ? community
                    ? `${(community.memberCount ?? 0).toLocaleString()} ${(community.memberCount ?? 0) === 1 ? "member" : "members"} · join to raid this mint`
                    : "First joiner binds this CA to the ShillBuff room."
                  : "Connect a wallet to join — we’ll ask you next."}
            </p>
            {status && token ? (
              <p className="coin-hub-status coin-hub-status-inline" role="status">
                {status}
              </p>
            ) : null}
          </div>
        </section>
      )}

      {token && !community ? (
        <section className="card coin-hub-community" aria-label="Community">
          <h3>${token.symbol} room</h3>
          <p className="muted">No room yet. The first wallet to join starts the community for this mint.</p>
        </section>
      ) : null}

      {community ? (
        <section className="card coin-hub-community" aria-label="Community">
          <div className="row coin-intel-head">
            <div>
              <h3>
                ${community.ticker} room
                {typeof community.memberCount === "number" ? (
                  <span className="muted coin-hub-member-count">
                    {" "}
                    · {community.memberCount.toLocaleString()}{" "}
                    {community.memberCount === 1 ? "member" : "members"}
                  </span>
                ) : null}
              </h3>
              <p className="muted coin-hub-community-name">{community.name}</p>
            </div>
            {you?.isLead && <span className="badge ok">You are CTO</span>}
            {isMember && !you?.isLead && <span className="badge">Joined</span>}
          </div>

          {leadCopy() && <p className="muted">{leadCopy()}</p>}

          {community.roomNote ? (
            <p className="coin-hub-room-note">{community.roomNote}</p>
          ) : null}

          {connected && isYouLead && !lead?.vacant ? (
            <RoomNoteForm
              initial={community.roomNote || ""}
              busy={busy}
              onSave={(note) => void saveRoomNote(note)}
            />
          ) : null}

          {(data?.members?.length ?? 0) > 0 && (
            <ul className="coin-hub-roster">
              {data?.members?.map((member) => {
                const name = member.displayName || (member.xHandle ? `@${member.xHandle}` : "");
                const duplicateName = Boolean(
                  name && (data.members ?? []).filter((row) => (row.displayName || (row.xHandle ? `@${row.xHandle}` : "")) === name).length > 1
                );
                return (
                  <li key={member.wallet}>
                    {name || shortAddress(member.wallet)}
                    {duplicateName ? <span className="muted"> · {shortAddress(member.wallet)}</span> : null}
                    {member.role === "lead" ? <span className="muted"> · CTO</span> : null}
                  </li>
                );
              })}
            </ul>
          )}

          {community.xCommunityUrl && (
            <p>
              <a href={community.xCommunityUrl} target="_blank" rel="noreferrer">
                Open X Community ↗
              </a>
            </p>
          )}

          {connected && isYouLead && !lead?.vacant && (
            <div className="coin-hub-xbind">
              <label>
                X Community URL
                <input
                  value={xUrl}
                  onChange={(e) => setXUrl(e.target.value)}
                  placeholder="https://x.com/i/communities/…"
                />
              </label>
              <button
                className="btn secondary btn-compact"
                disabled={busy}
                onClick={() => void bindXCommunity()}
              >
                {community.xCommunityUrl ? "Update" : "Link X"}
              </button>
            </div>
          )}

          <div className="row coin-hub-cta-row">
            {connected && lead?.vacant && (
              <button className="btn secondary" disabled={busy} onClick={() => void claimLead()}>
                Claim CTO lead
              </button>
            )}
            {connected && isYouLead && lead && lead.reason !== "resigned" && !lead.vacant && (
              <button className="btn secondary" disabled={busy} onClick={() => void resignLead()}>
                Resign CTO
              </button>
            )}
            {isMember && (
              <button className="btn secondary" disabled={busy} onClick={() => void leaveCommunity()}>
                Leave room
              </button>
            )}
          </div>
        </section>
      ) : null}

      {community && missions.length > 0 && (
        <section className="card coin-hub-missions" aria-label="Live missions">
          <h3>Live missions</h3>
          <ul className="coin-hub-mission-list">
            {missions.map((mission) => (
              <li key={mission.id}>
                <Link href={`/app/missions/${mission.id}`}>{mission.title}</Link>
                <span className="muted">
                  {" "}
                  · {mission.priority}
                  {typeof mission.remainingMs === "number"
                    ? ` · ${formatRemaining(mission.remainingMs)}`
                    : ""}
                  {typeof mission.claimsCount === "number" ? ` · ${mission.claimsCount} claims` : ""}
                </span>
                {mission.description ? (
                  <p className="muted coin-hub-mission-desc">{mission.description.slice(0, 140)}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      )}

      {data?.focus && (
        <FocusRaidCard focus={data.focus} showRoomLink={false} communityId={community?.id} />
      )}

      {/* Chart sits under the room. Audit, holders, X, and Buff AI follow as separate cards. */}
      {token ? (
        <div className="coin-hub-market" aria-label="Market chart">
          {token.chartUrl ? (
            <details className="card coin-hub-chart" open>
              <summary className="coin-hub-chart-summary">
                <span className="coin-hub-chart-title">Chart</span>
                {typeof change === "number" ? (
                  <span className={changeUp ? "price-change up" : "price-change down"}>
                    {changeUp ? "▲" : "▼"} {Math.abs(change).toFixed(2)}%
                    <span className="muted coin-hub-chg-window"> 24h</span>
                  </span>
                ) : (
                  <span className="muted">DexScreener</span>
                )}
              </summary>
              <iframe
                className="dex-chart"
                src={token.chartUrl}
                title="DexScreener chart"
                allow="clipboard-write"
                loading="lazy"
              />
            </details>
          ) : null}

          <CoinIntel
            chain={token.chainId}
            address={token.address}
            ticker={token.symbol}
            hasCommunity={Boolean(community)}
            snapshot={{
              name: token.name,
              ticker: token.symbol,
              chain: token.chainId,
              address: token.address,
              priceUsd: token.priceUsd,
              priceChange5m: token.priceChange5m,
              priceChange1h: token.priceChange1h,
              priceChange6h: token.priceChange6h,
              priceChange24h: token.priceChange24h,
              liquidityUsd: token.liquidityUsd,
              volume5mUsd: token.volume5mUsd,
              volume1hUsd: token.volume1hUsd,
              volume6hUsd: token.volume6hUsd,
              volume24hUsd: token.volume24hUsd,
              buys1h: token.buys1h,
              sells1h: token.sells1h,
              buys24h: token.buys24h,
              sells24h: token.sells24h,
              pairCreatedAt: token.pairCreatedAt,
              trustLevel: trust ? trustLabel(trust.level) : null,
              trustReason: trust?.reasons[0] ?? null
            }}
          />
        </div>
      ) : null}

      {otherChains.length > 0 && (
        <details className="card coin-hub-other">
          <summary>Same ticker on other chains ({otherChains.length})</summary>
          <p className="muted">Open only the mint you verified — copies often reuse the ticker.</p>
          <ul className="coin-hub-other-chains">
            {otherChains.map((listing) => (
              <li key={`${listing.chainId}-${listing.address}`}>
                <Link href={`/c/${listing.chainId}/${listing.address}`}>{listing.chainId}</Link>
                <span className="muted">
                  {" "}
                  · liq {formatUsd(listing.liquidityUsd)} · {shortAddress(listing.address)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {token ? (
        <div className="row coin-hub-footer-nav">
          <Link href="/app/leaderboard" className="btn secondary">
            Back to trending
          </Link>
        </div>
      ) : null}

    </main>
  );
}
