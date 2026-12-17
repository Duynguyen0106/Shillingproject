"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { API_BASE } from "../../../../lib/config";
import { storeCommunity } from "../../../../lib/community";
import { formatRemaining } from "../../../../lib/missionTime";
import { authHeaders, getStoredWallet, shortAddress } from "../../../../lib/session";
import { useConnectedWallet } from "../../../../lib/useConnectedWallet";
import ConnectWalletButton from "../../../ConnectWalletButton";
import FocusRaidCard from "../../../FocusRaidCard";
import CoinIntel from "./CoinIntel";
import type { FocusRaid } from "../../../../lib/shillAction";

function ShareCommunityBtn({ ticker, communityUrl }: { ticker: string; communityUrl: string }) {
  const text = `Raiding $${ticker} on ShillBuff! 🚀 Coordinate shills, earn points, redeem tokens.\n\nJoin: ${communityUrl}`;
  return (
    <a href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className="btn share-on-x-btn">
      𝕏 Share on X
    </a>
  );
}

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
    priceChange24h?: number | null;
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
    xCommunityUrl?: string | null;
    xCommunityId?: string | null;
  } | null;
  lead?: LeadSeat | null;
  you?: Membership | null;
  focus?: FocusRaid | null;
  ambiguous?: boolean;
  warning?: string;
};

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

export default function TokenHub({ chain, address }: { chain: string; address: string }) {
  const { connected, wallet } = useConnectedWallet();
  const [data, setData] = useState<LookupResponse | null>(null);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [status, setStatus] = useState("Loading DexScreener…");
  const [busy, setBusy] = useState(false);
  const [xUrl, setXUrl] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const load = async () => {
      const walletQs = getStoredWallet() ? `&wallet=${encodeURIComponent(getStoredWallet())}` : "";
      const res = await fetch(`${API_BASE}/tokens/lookup?chain=${encodeURIComponent(chain)}&address=${encodeURIComponent(address)}${walletQs}`);
      if (!res.ok) {
        setStatus("Token not found on DexScreener. Check the chain and contract.");
        return;
      }
      const body = (await res.json()) as LookupResponse;
      setData(body);
      if (body.community?.xCommunityUrl) setXUrl(body.community.xCommunityUrl);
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
      setStatus("");
    };
    void load();
  }, [chain, address, wallet]);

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
    if (!wallet) {
      setStatus("Connect a wallet first.");
      return;
    }
    setBusy(true);
    setStatus("Binding this contract to a ShillBuff community...");
    const res = await fetch(`${API_BASE}/communities/from-token`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({
        chainId: chain,
        contractAddress: address,
        wallet: getStoredWallet()
      })
    });
    if (!res.ok) {
      setStatus("Could not create the community. Connect and try again.");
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
      community: body.community,
      warning: current?.warning,
      trust: current?.trust,
      listings: current?.listings,
      proof: current?.proof,
      lead: body.lead ?? current?.lead,
      you: body.you ?? current?.you
    }));
    setStatus(
      body.created
        ? "Community created — open chat to talk with the room."
        : "Joined — open chat to talk with the community."
    );
    setBusy(false);
    window.setTimeout(() => {
      window.location.href = "/app/chat";
    }, 400);
  }

  async function claimLead() {
    const communityId = data?.community?.id;
    if (!wallet || !communityId) {
      setStatus("Connect a wallet first.");
      return;
    }
    setBusy(true);
    setStatus("Claiming the CTO lead seat...");
    const res = await fetch(`${API_BASE}/communities/${communityId}/lead/claim`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ wallet: getStoredWallet() })
    });
    const body = await res.json().catch(() => ({}));
    if (res.status === 409) {
      setStatus(body.error || "An active CTO already holds this mint.");
      if (body.lead) setData((current) => current ? { ...current, lead: body.lead } : current);
      setBusy(false);
      return;
    }
    if (!res.ok) {
      setStatus(body.error || "Could not claim lead.");
      setBusy(false);
      return;
    }
    setData((current) => current ? { ...current, lead: body.lead, you: body.you } : current);
    setStatus("You are the CTO lead for this mint. The community stays on this contract.");
    setBusy(false);
  }

  async function resignLead() {
    const communityId = data?.community?.id;
    if (!wallet || !communityId) return;
    setBusy(true);
    setStatus("Resigning CTO lead...");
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
    setData((current) => current ? { ...current, lead: body.lead, you: body.you } : current);
    setStatus("You resigned. Another joined wallet can claim CTO on this same mint.");
    setBusy(false);
  }

  async function bindXCommunity() {
    const communityId = data?.community?.id;
    if (!wallet || !communityId) {
      setStatus("Connect as CTO lead first.");
      return;
    }
    setBusy(true);
    setStatus("Binding X Community to this mint...");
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
    setData((current) => current ? {
      ...current,
      community: { ...current.community!, xCommunityUrl: body.xCommunity?.url, xCommunityId: body.xCommunity?.id }
    } : current);
    setXUrl(body.xCommunity?.url || xUrl);
    setStatus("X Community linked to this mint. New missions get a bonus post-in-community task.");
    setBusy(false);
  }

  const token = data?.token;
  const community = data?.community;
  const trust = data?.trust;
  const proof = data?.proof;
  const lead = data?.lead;
  const you = data?.you;
  const otherChains = (data?.listings ?? []).filter((listing) => listing.chainId !== chain);
  const isYouLead = Boolean(you?.isLead || (wallet && lead?.wallet && wallet.toLowerCase() === lead.wallet.toLowerCase()));

  const change = token?.priceChange24h;
  const changeUp = typeof change === "number" ? change >= 0 : null;
  const age = token ? pairAge(token.pairCreatedAt) : null;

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

  return (
    <main className="container coin-hub">
      <div className="kicker">Coin hub · contract-verified</div>
      <h1>{token ? `${token.name}` : "Token lookup"}</h1>
      {token && (
        <p className="muted coin-hub-sub">
          <strong>${token.symbol}</strong>
          {" · "}
          {token.chainId}
          {token.dexId ? ` · ${token.dexId}` : ""}
          {age ? ` · ${age}` : ""}
        </p>
      )}

      {token && (
        <div className="card coin-hub-identity">
          <div className="row coin-hub-identity-top">
            {token.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={token.imageUrl} alt="" width={48} height={48} className="coin-hub-logo" />
            )}
            <div className="coin-hub-identity-meta">
              <div className="row">
                <span className="badge">{token.chainId}</span>
                {proof?.communityTakeover && <span className="badge paid">Dex CTO</span>}
                {proof?.paidProfile && <span className="badge ok">Paid profile</span>}
                {proof?.ads && <span className="badge">Dex ads</span>}
                {trust && (
                  <span className={`badge ${trust.level === "high-risk" ? "high" : trust.level === "caution" ? "caution" : "ok"}`}>
                    trust: {trust.level}
                  </span>
                )}
              </div>
              <div className="coin-hub-price-line">
                <strong className="coin-hub-price">{formatPrice(token.priceUsd)}</strong>
                {typeof change === "number" && (
                  <span className={changeUp ? "price-change up" : "price-change down"}>
                    {changeUp ? "▲" : "▼"} {Math.abs(change).toFixed(2)}%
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
              <span className="muted">FDV</span>
              <strong>{formatUsd(token.fdvUsd ?? undefined)}</strong>
            </div>
            <div className="coin-hub-stat">
              <span className="muted">MCap</span>
              <strong>{formatUsd(token.marketCapUsd ?? undefined)}</strong>
            </div>
            <div className="coin-hub-stat">
              <span className="muted">Buys / Sells</span>
              <strong>
                {token.buys24h ?? "—"} / {token.sells24h ?? "—"}
              </strong>
            </div>
            <div className="coin-hub-stat">
              <span className="muted">Pair age</span>
              <strong>{age ?? "—"}</strong>
            </div>
          </div>

          <div className="coin-hub-ca">
            <code className="ca-full" title={token.address}>{token.address}</code>
            <button type="button" className="btn secondary btn-compact" onClick={() => void copyCa()}>
              {copied ? "Copied" : "Copy CA"}
            </button>
          </div>
          {(token.pairAddress || token.dexId) && (
            <p className="muted coin-hub-pair">
              {token.dexId ? `DEX ${token.dexId}` : "Pair"}
              {token.pairAddress ? ` · ${shortAddress(token.pairAddress)}` : ""}
            </p>
          )}
          <div className="row coin-hub-links">
            <a href={token.dexUrl} target="_blank" rel="noreferrer">
              DexScreener ↗
            </a>
            {(token.websites ?? []).slice(0, 2).map((url) => (
              <a key={url} href={url} target="_blank" rel="noreferrer">
                Website
              </a>
            ))}
            {(token.socials ?? []).slice(0, 4).map((social) => (
              <a key={social.url} href={social.url} target="_blank" rel="noreferrer">
                {social.type}
              </a>
            ))}
          </div>
          <p className="muted coin-hub-warning">
            {data?.warning || "Match the CA yourself. Telegram names can be cloned — this contract cannot."}
          </p>
        </div>
      )}

      {community ? (
        <div className="card coin-hub-community">
          <div className="row coin-intel-head">
            <h3>ShillBuff community</h3>
            {you?.isLead && <span className="badge ok">You are CTO lead</span>}
          </div>
          {community.description && <p className="muted">{community.description}</p>}
          {lead && (
            <p className="muted">
              {lead.reason === "occupied" && lead.wallet
                ? `CTO lead: ${lead.displayName || shortAddress(lead.wallet)}${typeof lead.remainingMs === "number" ? ` · seat opens in ${formatRemaining(lead.remainingMs)} if quiet` : ""}`
                : lead.reason === "inactive"
                  ? "CTO seat open — previous lead went quiet 48h."
                  : "No CTO lead — a joined wallet can claim the seat."}
            </p>
          )}
          {community.xCommunityUrl && (
            <p>
              <a href={community.xCommunityUrl} target="_blank" rel="noreferrer">Open X Community ↗</a>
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
              <button className="btn secondary btn-compact" disabled={busy} onClick={() => void bindXCommunity()}>
                {community.xCommunityUrl ? "Update" : "Bind"}
              </button>
            </div>
          )}
          <div className="row">
            {!connected && <ConnectWalletButton />}
            {connected && !you && (
              <button className="btn" disabled={busy} onClick={() => void bindCommunity()}>Join this mint</button>
            )}
            {connected && lead?.vacant && (
              <button className="btn" disabled={busy} onClick={() => void claimLead()}>
                {isYouLead ? "Keep CTO lead" : "Claim CTO lead"}
              </button>
            )}
            {connected && isYouLead && lead && lead.reason !== "resigned" && (
              <button className="btn secondary" disabled={busy} onClick={() => void resignLead()}>Resign CTO</button>
            )}
            <Link className="btn" href="/app/chat">Community chat</Link>
            <Link className="btn secondary" href="/app/feed">Shill feed</Link>
            <Link className="btn secondary" href="/app">Missions</Link>
          </div>
        </div>
      ) : (
        <div className="card coin-hub-community">
          <h3>No community bound yet</h3>
          <p className="muted">
            First connected wallet to bind this contract creates the only ShillBuff community for it.
          </p>
          {connected ? (
            <button className="btn" disabled={busy} onClick={() => void bindCommunity()}>Bind contract and open community</button>
          ) : (
            <ConnectWalletButton />
          )}
        </div>
      )}

      {data?.focus && <FocusRaidCard focus={data.focus} />}

      {community && (
        <div className="card">
          <h3>Live missions</h3>
          {missions.length === 0 ? (
            <p className="muted">No active missions yet.</p>
          ) : (
            missions.map((mission) => (
              <p key={mission.id}>
                <Link href={`/app/missions/${mission.id}`}>{mission.title}</Link>
                {" "}· {mission.priority}
                {typeof mission.remainingMs === "number" ? ` · ${formatRemaining(mission.remainingMs)}` : ""}
                {typeof mission.claimsCount === "number" ? ` · ${mission.claimsCount} claims` : ""}
              </p>
            ))
          )}
        </div>
      )}

      {trust && trust.reasons.length > 0 && (
        <details className="card coin-hub-trust">
          <summary>Trust signals · {trust.level}</summary>
          <p className="muted">DexScreener market signals — not a guarantee. Always match the contract yourself.</p>
          <ul>
            {trust.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </details>
      )}

      {otherChains.length > 0 && (
        <div className="card">
          <h3>Same ticker on other chains</h3>
          <p className="muted">Open only the mint you verified — copies often reuse the ticker.</p>
          <ul className="coin-hub-other-chains">
            {otherChains.map((listing) => (
              <li key={listing.chainId}>
                <Link href={`/c/${listing.chainId}/${listing.address}`}>{listing.chainId}</Link>
                <span className="muted"> · liq {formatUsd(listing.liquidityUsd)} · {shortAddress(listing.address)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {token?.chartUrl && (
        <details className="card coin-hub-chart">
          <summary>Chart</summary>
          <iframe
            className="dex-chart"
            src={token.chartUrl}
            title="DexScreener chart"
            allow="clipboard-write"
            loading="lazy"
          />
        </details>
      )}

      {token && <CoinIntel chain={token.chainId} address={token.address} ticker={token.symbol} />}

      {community && token && (
        <div className="card community-share-card">
          <h3>Invite raiders</h3>
          <p className="muted">Share this mint hub and bring more wallets into the raid room.</p>
          <div className="row" style={{ marginTop: "0.75rem", flexWrap: "wrap", gap: "0.5rem" }}>
            <ShareCommunityBtn ticker={token.symbol} communityUrl={typeof window !== "undefined" ? window.location.href : ""} />
            <Link href="/app/daily-quest" className="btn secondary">Daily Quest</Link>
            <Link href="/app/seasons" className="btn secondary">Seasons</Link>
            <Link href="/app/referral" className="btn secondary">Invite friends</Link>
          </div>
        </div>
      )}
      {status && <p>{status}</p>}
    </main>
  );
}
