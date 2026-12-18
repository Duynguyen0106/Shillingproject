import type { Prisma, PrismaClient } from "@prisma/client";
import { announceBuy } from "./roomBot";
import { publishLiveBuy, type LiveBuyEvent } from "./livefeed";

export const DEFAULT_BUY_ALERT_MIN_USD = 50;

export type BuyEventDto = {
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

export type NormalizedBuy = {
  txSig: string;
  buyer: string;
  side: "buy" | "sell";
  amountToken?: number | null;
  amountSol?: number | null;
  amountUsd?: number | null;
  raw?: unknown;
};

export function buyAlertMinUsd(): number {
  const raw = Number(process.env.BUY_ALERT_MIN_USD);
  if (Number.isFinite(raw) && raw >= 0) return raw;
  return DEFAULT_BUY_ALERT_MIN_USD;
}

export function serializeBuyEvent(row: {
  id: string;
  communityId: string;
  txSig: string;
  buyer: string;
  side: string;
  amountToken: number | null;
  amountSol: number | null;
  amountUsd: number | null;
  createdAt: Date;
}): BuyEventDto {
  return {
    id: row.id,
    communityId: row.communityId,
    txSig: row.txSig,
    buyer: row.buyer,
    side: row.side,
    amountToken: row.amountToken,
    amountSol: row.amountSol,
    amountUsd: row.amountUsd,
    createdAt: row.createdAt.toISOString()
  };
}

export function parseBuyFromSignalMetadata(
  metadata: Record<string, unknown> | null | undefined,
  sourceRef?: string | null
): NormalizedBuy | null {
  if (!metadata && !sourceRef) return null;
  const meta = metadata ?? {};
  const txSig = String(meta.txSig ?? meta.tx ?? meta.signature ?? sourceRef ?? "").trim();
  const buyer = String(meta.buyer ?? meta.wallet ?? meta.address ?? "").trim();
  if (!txSig || !buyer) return null;
  const sideRaw = String(meta.side ?? "buy").toLowerCase();
  const side = sideRaw === "sell" ? "sell" : "buy";
  return {
    txSig,
    buyer,
    side,
    amountToken: numOrNull(meta.amountToken ?? meta.tokenAmount ?? meta.tokens),
    amountSol: numOrNull(meta.amountSol ?? meta.sol ?? meta.solAmount),
    amountUsd: numOrNull(meta.amountUsd ?? meta.usd ?? meta.sizeUsd),
    raw: meta
  };
}

function numOrNull(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() && Number.isFinite(Number(v))) return Number(v);
  return null;
}

/**
 * Parse Helius enhanced-transaction webhook payloads into mint buys/sells.
 * Accepts an array of txs or `{ transactions: [...] }` / single object.
 */
export function parseHeliusBuyCandidates(
  body: unknown,
  mint: string
): NormalizedBuy[] {
  const mintLc = mint.trim().toLowerCase();
  if (!mintLc) return [];
  const txs = Array.isArray(body)
    ? body
    : body && typeof body === "object" && Array.isArray((body as { transactions?: unknown[] }).transactions)
      ? (body as { transactions: unknown[] }).transactions
      : body
        ? [body]
        : [];

  const out: NormalizedBuy[] = [];
  for (const tx of txs) {
    if (!tx || typeof tx !== "object") continue;
    const row = tx as Record<string, unknown>;
    const txSig = String(row.signature ?? row.txSig ?? "").trim();
    if (!txSig) continue;

    const tokenTransfers = Array.isArray(row.tokenTransfers)
      ? (row.tokenTransfers as Record<string, unknown>[])
      : [];
    const nativeTransfers = Array.isArray(row.nativeTransfers)
      ? (row.nativeTransfers as Record<string, unknown>[])
      : [];

    for (const transfer of tokenTransfers) {
      const mintAddr = String(transfer.mint ?? "").toLowerCase();
      if (mintAddr !== mintLc) continue;
      const toUser = String(transfer.toUserAccount ?? transfer.to ?? "").trim();
      const fromUser = String(transfer.fromUserAccount ?? transfer.from ?? "").trim();
      const tokenAmount = numOrNull(transfer.tokenAmount ?? transfer.amount);
      if (!toUser && !fromUser) continue;

      // Heuristic: inbound mint = buy; outbound = sell
      const isBuy = Boolean(toUser);
      const buyer = isBuy ? toUser : fromUser;
      if (!buyer) continue;

      let amountSol: number | null = null;
      const counterparty = isBuy ? fromUser : toUser;
      for (const nat of nativeTransfers) {
        const from = String(nat.fromUserAccount ?? nat.from ?? "");
        const to = String(nat.toUserAccount ?? nat.to ?? "");
        const lamports = numOrNull(nat.amount);
        if (lamports == null) continue;
        const sol = lamports / 1e9;
        if (isBuy && from === buyer && (!counterparty || to === counterparty || !to)) {
          amountSol = (amountSol ?? 0) + sol;
        }
        if (!isBuy && to === buyer && (!counterparty || from === counterparty || !from)) {
          amountSol = (amountSol ?? 0) + sol;
        }
      }

      out.push({
        txSig: `${txSig}:${buyer}:${isBuy ? "b" : "s"}`,
        buyer,
        side: isBuy ? "buy" : "sell",
        amountToken: tokenAmount,
        amountSol,
        amountUsd: numOrNull(row.amountUsd),
        raw: { signature: txSig, transfer, nativeTransfers }
      });
    }
  }
  return out;
}

export function passesBuyThreshold(buy: NormalizedBuy, minUsd = buyAlertMinUsd()): boolean {
  if (minUsd <= 0) return true;
  if (buy.amountUsd != null && Number.isFinite(buy.amountUsd)) {
    return buy.amountUsd >= minUsd;
  }
  // SOL proxy (~$100/SOL rough gate when USD missing) — only for buys
  if (buy.amountSol != null && Number.isFinite(buy.amountSol)) {
    return buy.amountSol * 100 >= minUsd;
  }
  // No size → allow (admin ingest may omit)
  return true;
}

export async function listBuyEvents(
  prisma: PrismaClient,
  communityId: string,
  opts: { limit?: number } = {}
): Promise<BuyEventDto[]> {
  const take = Math.min(Math.max(opts.limit ?? 30, 1), 100);
  const rows = await prisma.buyEvent.findMany({
    where: { communityId },
    orderBy: { createdAt: "desc" },
    take
  });
  return rows.map(serializeBuyEvent);
}

export async function recordBuyEvent(
  prisma: PrismaClient,
  community: { id: string; ticker: string },
  buy: NormalizedBuy,
  opts?: { announce?: boolean; minUsd?: number }
): Promise<{ event: BuyEventDto; created: boolean } | null> {
  if (!passesBuyThreshold(buy, opts?.minUsd ?? buyAlertMinUsd())) {
    return null;
  }
  const existing = await prisma.buyEvent.findUnique({
    where: { communityId_txSig: { communityId: community.id, txSig: buy.txSig } }
  });
  if (existing) {
    return { event: serializeBuyEvent(existing), created: false };
  }

  const row = await prisma.buyEvent.create({
    data: {
      communityId: community.id,
      txSig: buy.txSig,
      buyer: buy.buyer,
      side: buy.side,
      amountToken: buy.amountToken ?? null,
      amountSol: buy.amountSol ?? null,
      amountUsd: buy.amountUsd ?? null,
      raw: (buy.raw ?? undefined) as Prisma.InputJsonValue | undefined
    }
  });
  const event = serializeBuyEvent(row);
  const live: LiveBuyEvent = {
    type: "buy",
    communityId: community.id,
    buy: event
  };
  publishLiveBuy(live);

  if (opts?.announce !== false) {
    await announceBuy(prisma, {
      communityId: community.id,
      ticker: community.ticker,
      buyer: buy.buyer,
      side: buy.side,
      amountToken: buy.amountToken,
      amountSol: buy.amountSol,
      amountUsd: buy.amountUsd,
      txSig: buy.txSig.includes(":") ? buy.txSig.split(":")[0] : buy.txSig
    });
  }
  return { event, created: true };
}
