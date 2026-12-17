"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { API_BASE } from "../lib/config";

type Listing = {
  chainId: string;
  address: string;
  name: string;
  symbol: string;
  liquidityUsd: number;
  dexUrl: string;
};

type LookupResponse = {
  token?: { chainId: string; address: string; name: string; symbol: string };
  listings?: Listing[];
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
  id
}: {
  variant?: Variant;
  autoFocus?: boolean;
  id?: string;
}) {
  const router = useRouter();
  const reactId = useId();
  const inputId = id || `contract-search-${reactId}`;
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [matches, setMatches] = useState<Listing[]>([]);

  async function runLookup(raw: string) {
    const q = sanitizeQuery(raw);
    setQuery(q);

    if (q.length < 3 || (!looksLikeContractOrUrl(q) && q.length < 6)) {
      setMatches([]);
      setStatus("Paste a contract address or DexScreener URL.");
      return;
    }

    setBusy(true);
    setStatus("Looking up on DexScreener…");
    setMatches([]);
    try {
      const res = await fetch(`${API_BASE}/tokens/lookup?q=${encodeURIComponent(q)}`);
      if (res.status === 404) {
        setMatches([]);
        setStatus("No DexScreener market for that address. Double-check the CA or paste the DexScreener link.");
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
        setStatus("Could not resolve a contract from that search.");
        return;
      }

      // Ticker / fuzzy search with multiple hits → make the user pick
      if (data.ambiguous && listings.length > 1) {
        setMatches(listings);
        setStatus("Several markets matched — open the exact CA you verified.");
        return;
      }

      // Resolved CA (even multi-chain): open highest-liquidity market
      if (!data.ambiguous && listings.length > 1) {
        setMatches(listings);
        setStatus(`Found on ${listings.length} chains — opening ${dest.chainId} (highest liquidity).`);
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
      if (looksLikeContractOrUrl(cleaned)) {
        await runLookup(cleaned);
      } else {
        setStatus("Pasted — hit Find mint.");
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

  return (
    <div className={shellClass} id={variant === "hero" ? "find-mint" : undefined}>
      {variant !== "banner" && variant !== "compact" && (
        <div className="contract-search-head">
          <p className="contract-search-kicker">Find your mint</p>
          {variant === "hero" && <h2 className="contract-search-title">Paste a contract</h2>}
          {variant === "panel" && <h3 className="contract-search-title">Paste a contract</h3>}
          <p className="muted contract-search-hint">
            DexScreener link or token CA → opens the ShillBuff community for that mint.
          </p>
        </div>
      )}

      {(variant === "banner" || variant === "compact") && (
        <label className="contract-search-banner-label" htmlFor={inputId}>
          {variant === "compact" ? "Paste CA" : "Find mint"}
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
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void runLookup(query);
            }
          }}
          placeholder={
            variant === "banner"
              ? "CA or DexScreener URL…"
              : "0x… or dexscreener.com/…"
          }
          aria-label="Contract address or DexScreener URL"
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
            disabled={busy || sanitizeQuery(query).length < 3}
            onClick={() => void runLookup(query)}
          >
            {busy ? "…" : "Find mint"}
          </button>
        </div>
      </div>

      {status && (
        <p
          className={`contract-search-status${
            status.includes("failed") || status.includes("No DexScreener") ? " error" : ""
          }`}
          role="status"
        >
          {status}
        </p>
      )}

      {matches.length > 0 && (
        <ul className="contract-search-matches">
          {matches.map((match, i) => (
            <li key={`${match.chainId}-${match.address}`}>
              <Link className="contract-search-match" href={`/c/${match.chainId}/${match.address}`}>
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
                <span className="contract-search-match-cta">Open</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
