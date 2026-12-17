import bs58 from "bs58";
import nacl from "tweetnacl";

const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isSolanaAddress(value: string): boolean {
  if (!value || value.startsWith("0x") || !BASE58_RE.test(value)) return false;
  try {
    const bytes = bs58.decode(value);
    return bytes.length === 32;
  } catch {
    return false;
  }
}

export function buildSiwsMessage(input: {
  address: string;
  nonce: string;
  uri?: string;
  issuedAt?: string;
  domain?: string;
}): string {
  const issuedAt = input.issuedAt ?? new Date().toISOString();
  const uri = input.uri ?? "http://localhost:3000";
  let domain = input.domain;
  if (!domain) {
    try {
      domain = new URL(uri).host || "localhost";
    } catch {
      domain = "localhost";
    }
  }
  return [
    `${domain} wants you to sign in with your Solana account:`,
    input.address,
    "",
    "Sign in to ShillBuff.",
    "",
    `URI: ${uri}`,
    "Version: 1",
    `Nonce: ${input.nonce}`,
    `Issued At: ${issuedAt}`
  ].join("\n");
}

export function parseSiwsNonce(message: string): string | null {
  const match = message.match(/^Nonce: (\S+)$/m);
  return match?.[1] ?? null;
}

export function parseSiwsAddress(message: string): string | null {
  const address = message.split("\n")[1]?.trim();
  if (!address || !isSolanaAddress(address)) return null;
  return address;
}

export function parseSiwsUri(message: string): string | null {
  const match = message.match(/^URI: (\S+)$/m);
  return match?.[1] ?? null;
}

export function parseSiwsDomain(message: string): string | null {
  const first = message.split("\n")[0] || "";
  const match = first.match(/^(\S+) wants you to sign in with your Solana account:$/);
  return match?.[1] ?? null;
}

export function siwsMessageBoundToApp(message: string, appUrl: string): boolean {
  let expectedHost: string;
  try {
    expectedHost = new URL(appUrl).host || "localhost";
  } catch {
    expectedHost = "localhost";
  }
  const domain = parseSiwsDomain(message);
  const uri = parseSiwsUri(message);
  if (!domain || domain !== expectedHost) return false;
  if (!uri) return false;
  try {
    if (new URL(uri).origin !== new URL(appUrl).origin) return false;
  } catch {
    return false;
  }
  return true;
}

function decodeSignature(signature: string): Uint8Array | null {
  const trimmed = signature.trim();
  try {
    if (/^[0-9a-fA-F]+$/.test(trimmed) && trimmed.length === 128) {
      const out = new Uint8Array(64);
      for (let i = 0; i < 64; i += 1) out[i] = parseInt(trimmed.slice(i * 2, i * 2 + 2), 16);
      return out;
    }
    const bytes = bs58.decode(trimmed);
    return bytes.length === 64 ? bytes : null;
  } catch {
    return null;
  }
}

/** Verify an ed25519 signature over the UTF-8 SIWS message. */
export function verifySolanaMessage(input: {
  address: string;
  message: string;
  signature: string;
}): boolean {
  if (!isSolanaAddress(input.address)) return false;
  const sig = decodeSignature(input.signature);
  if (!sig) return false;
  try {
    const publicKey = bs58.decode(input.address);
    if (publicKey.length !== 32) return false;
    const messageBytes = new TextEncoder().encode(input.message);
    return nacl.sign.detached.verify(messageBytes, sig, publicKey);
  } catch {
    return false;
  }
}
