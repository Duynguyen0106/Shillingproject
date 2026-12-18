import type { PrismaClient } from "@prisma/client";
import { postSystemChatMessage, type ChatMessageMeta } from "./communityChat";

function shortWallet(wallet: string): string {
  const w = wallet.trim();
  if (w.length <= 10) return w;
  return `${w.slice(0, 4)}…${w.slice(-4)}`;
}

function labelRaider(raider?: { wallet?: string | null; displayName?: string | null; xHandle?: string | null } | null): string {
  if (raider?.displayName?.trim()) return raider.displayName.trim();
  if (raider?.xHandle) return `@${raider.xHandle.replace(/^@/, "")}`;
  if (raider?.wallet) return shortWallet(raider.wallet);
  return "raider";
}

async function safeAnnounce(
  prisma: PrismaClient,
  input: {
    communityId: string;
    kind: "RAID" | "BUY" | "SYSTEM";
    body: string;
    meta?: ChatMessageMeta | null;
  }
) {
  try {
    return await postSystemChatMessage(prisma, input);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(`[roomBot] announce ${input.kind} failed for ${input.communityId}:`, err);
    return null;
  }
}

export async function announceRaidStarted(
  prisma: PrismaClient,
  input: {
    communityId: string;
    ticker: string;
    authorHandle: string;
    postId: string;
    url: string;
    by?: { wallet?: string | null; displayName?: string | null } | null;
    rank?: number | null;
  }
) {
  const handle = input.authorHandle.replace(/^@/, "");
  const rankBit = input.rank != null ? ` · Top #${input.rank}` : "";
  const byBit = input.by ? ` · by ${labelRaider(input.by)}` : "";
  return safeAnnounce(prisma, {
    communityId: input.communityId,
    kind: "RAID",
    body: `RAID LIVE · @${handle}${rankBit} · $${input.ticker} · 2h${byBit}`,
    meta: {
      event: "raid_started",
      postId: input.postId,
      url: input.url,
      authorHandle: handle,
      ticker: input.ticker,
      rank: input.rank ?? null
    }
  });
}

export async function announceRaidJoined(
  prisma: PrismaClient,
  input: {
    communityId: string;
    postId: string;
    url: string;
    raider: { wallet: string; displayName?: string | null; xHandle?: string | null };
    liveRaiderCount?: number;
    raiderCount?: number;
    reshill?: boolean;
  }
) {
  if (input.reshill) return null;
  const n = input.liveRaiderCount ?? input.raiderCount;
  const countBit = n != null ? ` · ${n} raider${n === 1 ? "" : "s"}` : "";
  return safeAnnounce(prisma, {
    communityId: input.communityId,
    kind: "RAID",
    body: `${labelRaider(input.raider)} joined the raid${countBit}`,
    meta: {
      event: "raid_joined",
      postId: input.postId,
      url: input.url,
      wallet: input.raider.wallet,
      liveRaiderCount: input.liveRaiderCount ?? null,
      raiderCount: input.raiderCount ?? null
    }
  });
}

export async function announceRaidProved(
  prisma: PrismaClient,
  input: {
    communityId: string;
    postId: string;
    url: string;
    raider: { wallet: string; displayName?: string | null; xHandle?: string | null };
    pointsAwarded: number;
    provedCount?: number;
  }
) {
  const pts = Math.max(0, Math.round(input.pointsAwarded));
  const provedBit = input.provedCount != null ? ` · ${input.provedCount} proved` : "";
  return safeAnnounce(prisma, {
    communityId: input.communityId,
    kind: "RAID",
    body: `+${pts} pts · ${labelRaider(input.raider)} proved reply${provedBit}`,
    meta: {
      event: "raid_proved",
      postId: input.postId,
      url: input.url,
      wallet: input.raider.wallet,
      pointsAwarded: pts,
      provedCount: input.provedCount ?? null
    }
  });
}

export async function announceRaidCleared(
  prisma: PrismaClient,
  input: { communityId: string; ticker?: string | null; reason?: "cleared" | "expired" }
) {
  const ticker = input.ticker ? ` · $${input.ticker}` : "";
  const expired = input.reason === "expired";
  return safeAnnounce(prisma, {
    communityId: input.communityId,
    kind: "RAID",
    body: expired ? `Raid ended${ticker} · window closed` : `Raid ended${ticker}`,
    meta: {
      event: expired ? "raid_ended" : "raid_cleared",
      ticker: input.ticker ?? null,
      reason: input.reason ?? "cleared"
    }
  });
}

export async function announceBuy(
  prisma: PrismaClient,
  input: {
    communityId: string;
    ticker: string;
    buyer: string;
    side?: string;
    amountToken?: number | null;
    amountSol?: number | null;
    amountUsd?: number | null;
    txSig: string;
  }
) {
  const side = (input.side || "buy").toLowerCase() === "sell" ? "SELL" : "BUY";
  const parts: string[] = [side];
  if (input.amountSol != null && Number.isFinite(input.amountSol)) {
    parts.push(`${trimNum(input.amountSol)} SOL`);
  } else if (input.amountUsd != null && Number.isFinite(input.amountUsd)) {
    parts.push(`$${trimNum(input.amountUsd)}`);
  }
  if (input.amountToken != null && Number.isFinite(input.amountToken)) {
    parts.push(`${formatTokenAmt(input.amountToken)} $${input.ticker}`);
  } else {
    parts.push(`$${input.ticker}`);
  }
  parts.push(shortWallet(input.buyer));
  return safeAnnounce(prisma, {
    communityId: input.communityId,
    kind: "BUY",
    body: parts.join(" · "),
    meta: {
      event: "buy",
      side: side.toLowerCase(),
      buyer: input.buyer,
      amountToken: input.amountToken ?? null,
      amountSol: input.amountSol ?? null,
      amountUsd: input.amountUsd ?? null,
      txSig: input.txSig,
      ticker: input.ticker
    }
  });
}

function trimNum(n: number): string {
  if (Math.abs(n) >= 1000) return n.toFixed(0);
  if (Math.abs(n) >= 10) return n.toFixed(2);
  return n.toFixed(3).replace(/\.?0+$/, "");
}

function formatTokenAmt(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return trimNum(n);
}
