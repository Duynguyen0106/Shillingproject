"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { API_BASE } from "../lib/config";
import { needsRoomName } from "./JoinNameCard";
import { roomEnterHref, storeCommunity } from "../lib/community";
import {
  authHeaders,
  getStoredDisplayName,
  getStoredToken,
  getStoredWallet
} from "../lib/session";

type Listing = {
  chainId: string;
  address: string;
  name: string;
  symbol: string;
  liquidityUsd: number;
  dexUrl: string;
};

type CommunityHit = {
  id: string;
  name: string;
  ticker: string;
  chainId?: string | null;
  contractAddress?: string | null;
  description?: string | null;
  imageUrl?: string | null;
};

type LookupResponse = {
  token?: { chainId: string; address: string; name: string; symbol: string };
  listings?: Listing[];
  community?: CommunityHit | null;
  ambiguous?: boolean;
  warning?: string;
  error?: string;
};

type Variant = "hero" | "banner" | "panel" | "compact";

function shortCa(address: string): string {
  if (address.length < 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

/** Match server sanitizeTokenQuery — strip paste noise before lookup. */
function sanitizeQuery(input: string): string {
  return input
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .trim()
    .replace(/^['"]+|['"]+$/g, "")
    .replace(/^(ca|contract|mint|token|address)\s*[:=#]\s*/i, "")
    .trim();
}

function looksLikeContractOrUrl(q: string): boolean {
  if (q.startsWith("0x") && q.length >= 42) return true;
  if (/dexscreener\.com/i.test(q) || q.includes("/")) return true;
  if (q.length >= 32 && /^[1-9A-HJ-NP-Za-km-z]+$/.test(q)) return true;
  return false;
}

export default function ContractSearch({
  variant = "panel",
  autoFocus = false,
  id,
  /** Prefer showing community Join instead of auto-opening the hub. */
  preferJoin = false
}: {
  variant?: Variant;
  autoFocus?: boolean;
  id?: string;
  preferJoin?: boolean;
}) {
  const router = useRouter();
  const reactId = useId();
  const inputId = id || `contract-search-${reactId}`;
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [joining, setJoining] = useState(false);
  const [matches, setMatches] = useState<Listing[]>([]);
  const [hit, setHit] = useState<{
    token: { chainId: string; address: string; name: string; symbol: string };
    community: CommunityHit | null;
  } | null>(null);

  async function joinCommunity(community: CommunityHit) {
    const wallet = getStoredWallet();
    const token = getStoredToken();
    if (!wallet || !token) {
      setStatus("Connect a wallet and sign in, then Join.");
      return;
    }
    if (needsRoomName()) {
      const chain = community.chainId;
      const address = community.contractAddress;
      if (chain && address) {
        setStatus("Choose a room name on the coin hub, then join.");
        router.push(`/c/${chain}/${address}`);
        return;
      }
    }
    setJoining(true);
    try {
      const res = await fetch(`${API_BASE}/communities/${community.id}/join`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ wallet, displayName: getStoredDisplayName() })
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setStatus(body?.error || "Join failed.");
        return;
      }
      storeCommunity({
        id: community.id,
        ticker: community.ticker,
        name: community.name,
        chainId: community.chainId,
        contractAddress: community.contractAddress
      });
      setStatus(`Joined $${community.ticker}. Opening community room…`);
      window.location.href = roomEnterHref(community.id);
    } catch {
      setStatus("Join failed. Check your connection.");
    } finally {
      setJoining(false);
    }
  }

  async function runLookup(raw: string) {
    const q = sanitizeQuery(raw);
    setQuery(q);
    setHit(null);

    if (q.length < 2) {
      setMatches([]);
      setStatus("Search a ticker, coin name, or contract address.");
      return;
    }

    setBusy(true);
    setStatus("Searching…");
    setMatches([]);
    try {
      const res = await fetch(`${API_BASE}/tokens/lookup?q=${encodeURIComponent(q)}`, {
        headers: authHeaders()
      });
      if (res.status === 404) {
        setMatches([]);
        setStatus("No coin found. Try a ticker, full contract, or DexScreener link.");
        return;
      }
      if (!res.ok) {
        setMatches([]);
        setStatus("Lookup failed. Try again in a moment.");
        return;
      }
      const data = (await res.json()) as LookupResponse;
      const listings = data.listings?.length
        ? data.listings
        : data.token
          ? [{
              chainId: data.token.chainId,
              address: data.token.address,
              name: data.token.name,
              symbol: data.token.symbol,
              liquidityUsd: 0,
              dexUrl: ""
            }]
          : [];

      const dest = data.token ?? listings[0];
      if (!dest?.chainId || !dest?.address) {
        setMatches([]);
        setStatus("Could not resolve a coin from that search.");
        return;
      }

      const community = data.community ?? null;

      // Ambiguous ticker search → pick from list
      if (data.ambiguous && listings.length > 1) {
        setMatches(listings);
        setStatus("Several coins matched — pick the one you want.");
        return;
      }

      if (preferJoin || variant === "hero" || variant === "compact" || variant === "panel") {
        setHit({
          token: {
            chainId: dest.chainId,
            address: dest.address,
            name: dest.name || dest.symbol || "Token",
            symbol: dest.symbol || "TOKEN"
          },
          community
        });
        setMatches(listings.length > 1 ? listings : []);
        setStatus(
          community
            ? `Found $${community.ticker} — join the community to shill.`
            : `Found $${dest.symbol || "TOKEN"} — no community yet. Open the hub to create one.`
        );
        return;
      }

      // Banner (bind flow): go straight to hub
      if (listings.length > 1) {
        setMatches(listings);
        setStatus(`Found on ${listings.length} chains — opening ${dest.chainId}.`);
      } else {
        setStatus("");
        setMatches([]);
      }
      router.push(`/c/${dest.chainId}/${dest.address}`);
    } catch {
      setMatches([]);
      setStatus("Lookup failed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function pasteFromClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      if (!text?.trim()) {
        setStatus("Clipboard is empty.");
        return;
      }
      const cleaned = sanitizeQuery(text);
      setQuery(cleaned);
      if (looksLikeContractOrUrl(cleaned) || cleaned.length >= 2) {
        await runLookup(cleaned);
      } else {
        setStatus("Pasted — hit Search.");
      }
    } catch {
      setStatus("Couldn’t read clipboard — paste into the field instead.");
    }
  }

  const shellClass =
    variant === "banner" || variant === "compact"
      ? `contract-search contract-search-banner${variant === "compact" ? " trend-mint-search" : ""}`
      : variant === "hero"
        ? "contract-search contract-search-hero"
        : "contract-search contract-search-panel";

  const showJoinResult = Boolean(hit);

  return (
    <div className={shellClass} id={variant === "hero" || variant === "compact" ? "find-mint" : undefined}>
      {variant !== "banner" && variant !== "compact" && (
        <div className="contract-search-head">
          <p className="contract-search-kicker">Find a coin</p>
          {variant === "hero" && <h2 className="contract-search-title">Search any coin</h2>}
          {variant === "panel" && <h3 className="contract-search-title">Search any coin</h3>}
          <p className="muted contract-search-hint">
            Ticker, name, or contract — see the community and join to shill.
          </p>
        </div>
      )}

      {(variant === "banner" || variant === "compact") && (
        <label className="contract-search-banner-label" htmlFor={inputId}>
          {variant === "compact" ? "Contract address" : "Find coin"}
        </label>
      )}

      <div className="contract-search-bar">
        <input
          id={inputId}
          className="contract-search-input"
          value={query}
          autoFocus={autoFocus}
          autoComplete="off"
          spellCheck={false}
          inputMode="text"
          enterKeyHint="search"
          onChange={(e) => {
            setQuery(e.target.value);
            if (status) setStatus("");
            if (matches.length) setMatches([]);
            if (hit) setHit(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void runLookup(query);
            }
          }}
          placeholder={
            variant === "compact"
              ? "Paste contract address…"
              : variant === "banner"
                ? "Paste CA…"
                : "$PEPE, coin name, or contract…"
          }
          aria-label={
            variant === "compact" || variant === "banner"
              ? "Paste contract address"
              : "Search coin by ticker, name, or contract"
          }
        />
        <div className="contract-search-actions">
          <button
            type="button"
            className="btn secondary btn-compact contract-search-paste"
            onClick={() => void pasteFromClipboard()}
            disabled={busy}
          >
            Paste
          </button>
          <button
            type="button"
            className="btn btn-compact contract-search-go"
            disabled={busy || sanitizeQuery(query).length < 2}
            onClick={() => void runLookup(query)}
          >
            {busy ? "…" : "Search"}
          </button>
        </div>
      </div>

      {status && (
        <p
          className={`contract-search-status${
            status.includes("failed") || status.includes("No coin") ? " error" : ""
          }`}
          role="status"
        >
          {status}
        </p>
      )}

      {showJoinResult && hit && (
        <div className="coin-find-result">
          <div className="coin-find-result-main">
            <span className="coin-find-sym">${hit.token.symbol}</span>
            <div>
              <strong>{hit.community?.name || hit.token.name}</strong>
              <p className="muted">
                {hit.token.chainId} · {shortCa(hit.token.address)}
                {hit.community ? " · community ready" : " · no community yet"}
              </p>
            </div>
          </div>
          <div className="coin-find-result-actions">
            {hit.community ? (
              <>
                <button
                  type="button"
                  className="btn"
                  disabled={joining}
                  onClick={() => void joinCommunity(hit.community!)}
                >
                  {joining ? "Joining…" : `Join $${hit.community.ticker}`}
                </button>
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => {
                    storeCommunity({
                      id: hit.community!.id,
                      ticker: hit.community!.ticker,
                      name: hit.community!.name,
                      chainId: hit.community!.chainId ?? hit.token.chainId,
                      contractAddress: hit.community!.contractAddress ?? hit.token.address
                    });
                    window.location.href = roomEnterHref(hit.community!.id);
                  }}
                >
                  Open room
                </button>
              </>
            ) : (
              <Link className="btn" href={`/c/${hit.token.chainId}/${hit.token.address}`}>
                Open hub & create
              </Link>
            )}
          </div>
        </div>
      )}

      {matches.length > 0 && (
        <ul className="contract-search-matches">
          {matches.map((match, i) => (
            <li key={`${match.chainId}-${match.address}`}>
              <button
                type="button"
                className="contract-search-match"
                onClick={() => {
                  void runLookup(`${match.chainId}:${match.address}`);
                }}
              >
                <span className="contract-search-match-sym">
                  {match.symbol || "TOKEN"}
                </span>
                <span className="contract-search-match-meta">
                  <strong>
                    {match.name || "Unknown"}
                    {i === 0 ? " · best liq" : ""}
                  </strong>
                  <span className="muted">
                    {match.chainId} · {shortCa(match.address)}
                    {match.liquidityUsd > 0 ? ` · $${Math.round(match.liquidityUsd).toLocaleString()} liq` : ""}
                  </span>
                </span>
                <span className="contract-search-match-cta">Select</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
