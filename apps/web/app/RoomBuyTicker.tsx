"use client";

import { useCallback, useEffect, useState } from "react";
import { API_BASE } from "../lib/config";

export type BuyTapeItem = {
  id: string;
  communityId: string;
  txSig: string;
  buyer: string;
  side: string;
  amountToken: number | null;
  amountSol: number | null;
  amountUsd: number | null;
  createdAt: string;
};

function shortWallet(wallet: string): string {
  const w = wallet.trim();
  if (w.length <= 10) return w;
  return `${w.slice(0, 4)}…${w.slice(-4)}`;
}

function trimNum(n: number): string {
  if (Math.abs(n) >= 1000) return n.toFixed(0);
  if (Math.abs(n) >= 10) return n.toFixed(2);
  return n.toFixed(3).replace(/\.?0+$/, "");
}

function formatToken(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return trimNum(n);
}

function labelBuy(buy: BuyTapeItem, ticker: string): string {
  const side = (buy.side || "buy").toLowerCase() === "sell" ? "SELL" : "BUY";
  const bits: string[] = [side];
  if (buy.amountSol != null) bits.push(`${trimNum(buy.amountSol)} SOL`);
  else if (buy.amountUsd != null) bits.push(`$${trimNum(buy.amountUsd)}`);
  if (buy.amountToken != null) bits.push(`${formatToken(buy.amountToken)} $${ticker}`);
  bits.push(shortWallet(buy.buyer));
  return bits.join(" · ");
}

export default function RoomBuyTicker({
  communityId,
  ticker,
  liveBuys,
  collapsed = false,
  buyAlerts
}: {
  communityId: string;
  ticker: string;
  liveBuys?: BuyTapeItem[];
  /** When true (e.g. live raid), tuck the tape under a disclosure so chat stays primary. */
  collapsed?: boolean;
  buyAlerts?: { configured?: boolean; chainSupported?: boolean; minUsd?: number } | null;
}) {
  const [buys, setBuys] = useState<BuyTapeItem[]>([]);
  const [alerts, setAlerts] = useState(buyAlerts ?? null);

  const merge = useCallback((incoming: BuyTapeItem[]) => {
    setBuys((prev) => {
      const map = new Map<string, BuyTapeItem>();
      for (const b of [...incoming, ...prev]) map.set(b.id, b);
      return [...map.values()]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 24);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      fetch(`${API_BASE}/communities/${communityId}/buys?limit=16`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((body: { buys?: BuyTapeItem[]; buyAlerts?: { configured?: boolean; chainSupported?: boolean; minUsd?: number } } | null) => {
          if (cancelled || !body) return;
          if (body.buys) merge(body.buys);
          if (body.buyAlerts) setAlerts(body.buyAlerts);
        })
        .catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, 12_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [communityId, merge]);

  useEffect(() => {
    if (liveBuys?.length) merge(liveBuys);
  }, [liveBuys, merge]);

  if (buys.length === 0) {
    const minUsd = alerts?.minUsd ?? buyAlerts?.minUsd ?? 50;
    const supported = alerts?.chainSupported ?? buyAlerts?.chainSupported;
    const configured = alerts?.configured ?? buyAlerts?.configured;
    const copy = supported === false
      ? "Buy alerts cover Solana rooms."
      : configured === false
        ? "Buy alerts are off until the Solana webhook is connected."
        : `No buys over $${minUsd} yet.`;
    return (
      <p className="room-buy-empty muted" role="status">
        {copy}
      </p>
    );
  }

  const rail = (
    <div className="room-buy-ticker-rail">
      {buys.slice(0, collapsed ? 8 : 12).map((buy) => (
        <a
          key={buy.id}
          className={`room-buy-chip room-buy-chip-${(buy.side || "buy").toLowerCase() === "sell" ? "sell" : "buy"}`}
          href={`https://solscan.io/tx/${encodeURIComponent(buy.txSig.split(":")[0])}`}
          target="_blank"
          rel="noreferrer"
          title={labelBuy(buy, ticker)}
        >
          {labelBuy(buy, ticker)}
        </a>
      ))}
    </div>
  );

  if (collapsed) {
    return (
      <details className="room-buy-ticker room-buy-ticker-collapsed" aria-label="Recent buys">
        <summary>Tape · {buys.length}</summary>
        {rail}
      </details>
    );
  }

  return (
    <div className="room-buy-ticker" aria-label="Recent buys">
      {rail}
    </div>
  );
}
