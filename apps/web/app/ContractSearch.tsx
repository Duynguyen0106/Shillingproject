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
};

type Variant = "hero" | "banner" | "panel";

function shortCa(address: string): string {
  if (address.length < 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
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

  async function search() {
    const q = query.trim();
    const looksLikeCaOrUrl =
      q.startsWith("0x") ||
      q.includes("dexscreener.com") ||
      q.includes("/") ||
      q.length >= 32;
    if (q.length < 3 || (!looksLikeCaOrUrl && q.length < 6)) {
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
        setStatus("No market found. Copy the CA from the token’s DexScreener page.");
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
      if (listings.length === 0) {
        setMatches([]);
        setStatus("Could not resolve a contract from that search.");
        return;
      }
      if (data.ambiguous || listings.length > 1) {
        setMatches(listings);
        setStatus(
          data.ambiguous
            ? "Several markets matched — pick the one you verified."
            : "This CA trades on multiple chains — pick the market you verified."
        );
        return;
      }
      setStatus("");
      router.push(`/c/${listings[0].chainId}/${listings[0].address}`);
    } catch {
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
      setQuery(text.trim());
      setStatus("Pasted — hit Find mint.");
    } catch {
      setStatus("Couldn’t read clipboard — paste into the field instead.");
    }
  }

  const shellClass =
    variant === "banner"
      ? "contract-search contract-search-banner"
      : variant === "hero"
        ? "contract-search contract-search-hero"
        : "contract-search contract-search-panel";

  return (
    <div className={shellClass} id={variant === "hero" ? "find-mint" : undefined}>
      {variant !== "banner" && (
        <div className="contract-search-head">
          <p className="contract-search-kicker">Find your mint</p>
          {variant === "hero" && <h2 className="contract-search-title">Paste a contract</h2>}
          {variant === "panel" && <h3 className="contract-search-title">Paste a contract</h3>}
          <p className="muted contract-search-hint">
            DexScreener link or token CA → opens the ShillBuff community for that mint.
          </p>
        </div>
      )}

      {variant === "banner" && (
        <label className="contract-search-banner-label" htmlFor={inputId}>
          Find mint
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
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void search();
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
            disabled={busy || query.trim().length < 3}
            onClick={() => void search()}
          >
            {busy ? "…" : "Find mint"}
          </button>
        </div>
      </div>

      {status && (
        <p className={`contract-search-status${status.includes("failed") || status.includes("No market") ? " error" : ""}`} role="status">
          {status}
        </p>
      )}

      {matches.length > 0 && (
        <ul className="contract-search-matches">
          {matches.map((match) => (
            <li key={`${match.chainId}-${match.address}`}>
              <Link className="contract-search-match" href={`/c/${match.chainId}/${match.address}`}>
                <span className="contract-search-match-sym">
                  {match.symbol || "TOKEN"}
                </span>
                <span className="contract-search-match-meta">
                  <strong>{match.name || "Unknown"}</strong>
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
