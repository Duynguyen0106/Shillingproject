import type { PrismaClient } from "@prisma/client";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const NONCE_TTL_MS = 10 * 60 * 1000; // 10 minutes

/** In-memory overlay for tests + hot path; DB is source of truth across restarts. */
const memorySessions = new Map<string, { wallet: string; expiresAt: number }>();
const memoryNonces = new Map<string, { address: string; expiresAt: number }>();

export function injectTestSession(token: string, wallet: string): void {
  memorySessions.set(token, { wallet, expiresAt: Date.now() + SESSION_TTL_MS });
}

export async function putSiweNonce(
  prisma: PrismaClient,
  nonce: string,
  address: string
): Promise<void> {
  const expiresAt = Date.now() + NONCE_TTL_MS;
  memoryNonces.set(nonce, { address, expiresAt });
  try {
    await prisma.siweNonce.upsert({
      where: { nonce },
      create: { nonce, address, expiresAt: new Date(expiresAt) },
      update: { address, expiresAt: new Date(expiresAt) }
    });
  } catch {
    // Tests may pass a stub prisma — memory still works
  }
}

export async function takeSiweNonce(
  prisma: PrismaClient,
  nonce: string
): Promise<{ address: string; expiresAt: number } | undefined> {
  const mem = memoryNonces.get(nonce);
  memoryNonces.delete(nonce);

  let row: { address: string; expiresAt: Date } | null = null;
  try {
    row = await prisma.siweNonce.findUnique({ where: { nonce } });
    if (row) await prisma.siweNonce.delete({ where: { nonce } }).catch(() => undefined);
  } catch {
    /* stub prisma */
  }

  if (mem) return mem;
  if (!row) return undefined;
  return { address: row.address, expiresAt: row.expiresAt.getTime() };
}

export async function putSession(
  prisma: PrismaClient,
  token: string,
  wallet: string
): Promise<void> {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  memorySessions.set(token, { wallet, expiresAt });
  try {
    await prisma.authSession.upsert({
      where: { token },
      create: { token, wallet, expiresAt: new Date(expiresAt) },
      update: { wallet, expiresAt: new Date(expiresAt) }
    });
  } catch {
    /* stub prisma */
  }
}

export async function getSessionWallet(
  prisma: PrismaClient,
  token: string
): Promise<string | undefined> {
  const mem = memorySessions.get(token);
  if (mem) {
    if (mem.expiresAt < Date.now()) {
      memorySessions.delete(token);
    } else {
      return mem.wallet;
    }
  }

  try {
    const row = await prisma.authSession.findUnique({ where: { token } });
    if (!row) return undefined;
    if (row.expiresAt.getTime() < Date.now()) {
      await prisma.authSession.delete({ where: { token } }).catch(() => undefined);
      return undefined;
    }
    memorySessions.set(token, { wallet: row.wallet, expiresAt: row.expiresAt.getTime() });
    return row.wallet;
  } catch {
    return undefined;
  }
}

export async function deleteSession(prisma: PrismaClient, token: string): Promise<void> {
  memorySessions.delete(token);
  try {
    await prisma.authSession.delete({ where: { token } }).catch(() => undefined);
  } catch {
    /* stub */
  }
}

function sessionWalletMatch(stored: string, wallet: string): boolean {
  if (/^0x[a-fA-F0-9]{40}$/.test(stored) && /^0x[a-fA-F0-9]{40}$/.test(wallet)) {
    return stored.toLowerCase() === wallet.toLowerCase();
  }
  return stored === wallet;
}

/** Revoke every session for a wallet (disconnect / compromise response). */
export async function deleteSessionsForWallet(prisma: PrismaClient, wallet: string): Promise<void> {
  for (const [token, row] of memorySessions) {
    if (sessionWalletMatch(row.wallet, wallet)) memorySessions.delete(token);
  }
  try {
    await prisma.authSession.deleteMany({ where: { wallet } });
  } catch {
    /* stub */
  }
}
