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

function solMovedBy(
  nativeTransfers: Record<string, unknown>[],
  wallet: string,
  direction: "out" | "in"
): number {
  let total = 0;
  for (const nat of nativeTransfers) {
    const from = String(nat.fromUserAccount ?? nat.from ?? "");
    const to = String(nat.toUserAccount ?? nat.to ?? "");
    const lamports = numOrNull(nat.amount);
    if (lamports == null) continue;
    if (direction === "out" && from === wallet) total += lamports / 1e9;
    if (direction === "in" && to === wallet) total += lamports / 1e9;
  }
  return total;
}

/**
 * Parse Helius enhanced-transaction webhook payloads into mint buys/sells.
 * Buy = wallet receives mint tokens and spends SOL.
 * Sell = wallet sends mint tokens and receives SOL.
 */
export function parseHeliusBuyCandidates(body: unknown, mint: string): NormalizedBuy[] {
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

    // Prefer the fee payer as the human trader (pool accounts are usually not payers).
    const feePayer = String(row.feePayer ?? row.feePayerAccount ?? "").trim();

    for (const transfer of tokenTransfers) {
      const mintAddr = String(transfer.mint ?? "").toLowerCase();
      if (mintAddr !== mintLc) continue;
      const toUser = String(transfer.toUserAccount ?? transfer.to ?? "").trim();
      const fromUser = String(transfer.fromUserAccount ?? transfer.from ?? "").trim();
      const tokenAmount = numOrNull(transfer.tokenAmount ?? transfer.amount);
      if (!toUser && !fromUser) continue;

      const solOutReceiver = toUser ? solMovedBy(nativeTransfers, toUser, "out") : 0;
      const solInSender = fromUser ? solMovedBy(nativeTransfers, fromUser, "in") : 0;

      let side: "buy" | "sell" | null = null;
      let trader = "";
      let amountSol: number | null = null;

      if (feePayer && toUser === feePayer && solOutReceiver > 0) {
        side = "buy";
        trader = feePayer;
        amountSol = solOutReceiver;
      } else if (feePayer && fromUser === feePayer && solInSender > 0) {
        side = "sell";
        trader = feePayer;
        amountSol = solInSender;
      } else if (!feePayer && toUser && solOutReceiver > 0 && !(fromUser && solInSender > 0)) {
        // Fallback when feePayer missing: one-sided SOL signal only
        side = "buy";
        trader = toUser;
        amountSol = solOutReceiver;
      } else if (!feePayer && fromUser && solInSender > 0 && !(toUser && solOutReceiver > 0)) {
        side = "sell";
        trader = fromUser;
        amountSol = solInSender;
      } else {
        continue;
      }

      out.push({
        txSig: `${txSig}:${trader}:${side === "buy" ? "b" : "s"}`,
        buyer: trader,
        side,
        amountToken: tokenAmount,
        amountSol,
        amountUsd: numOrNull(row.amountUsd),
        raw: { signature: txSig, transfer, nativeTransfers, feePayer: feePayer || null }
      });
    }
  }
  return out;
}

export function passesBuyThreshold(
  buy: NormalizedBuy,
  minUsd = buyAlertMinUsd(),
  opts?: { requireSize?: boolean }
): boolean {
  const hasUsd = buy.amountUsd != null && Number.isFinite(buy.amountUsd);
  const hasSol = buy.amountSol != null && Number.isFinite(buy.amountSol);
  if (opts?.requireSize && !hasUsd && !hasSol) return false;
  if (minUsd <= 0) return true;
  if (hasUsd) return (buy.amountUsd as number) >= minUsd;
  if (hasSol) return (buy.amountSol as number) * 100 >= minUsd;
  // Admin ingest may omit size unless requireSize is set
  return !opts?.requireSize;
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
  opts?: { announce?: boolean; minUsd?: number; requireSize?: boolean }
): Promise<{ event: BuyEventDto; created: boolean } | null> {
  if (
    !passesBuyThreshold(buy, opts?.minUsd ?? buyAlertMinUsd(), {
      requireSize: opts?.requireSize
    })
  ) {
    return null;
  }

  try {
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
    publishLiveBuy({
      type: "buy",
      communityId: community.id,
      buy: event
    });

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
  } catch (err) {
    // Concurrent webhook duplicates hit @@unique([communityId, txSig])
    const code = (err as { code?: string } | null)?.code;
    if (code === "P2002") {
      const existing = await prisma.buyEvent.findUnique({
        where: { communityId_txSig: { communityId: community.id, txSig: buy.txSig } }
      });
      if (existing) return { event: serializeBuyEvent(existing), created: false };
    }
    throw err;
  }
}
