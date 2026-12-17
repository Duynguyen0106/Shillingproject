import { describe, expect, it } from "vitest";
import bs58 from "bs58";
import nacl from "tweetnacl";
import {
  buildSiwsMessage,
  isSolanaAddress,
  parseSiwsAddress,
  parseSiwsNonce,
  siwsMessageBoundToApp,
  verifySolanaMessage
} from "./solanaAuth";

describe("solanaAuth", () => {
  it("accepts valid Solana pubkeys and rejects EVM / junk", () => {
    const key = nacl.sign.keyPair();
    const address = bs58.encode(key.publicKey);
    expect(isSolanaAddress(address)).toBe(true);
    expect(isSolanaAddress("0x1111111111111111111111111111111111111111")).toBe(false);
    expect(isSolanaAddress("not-a-key")).toBe(false);
  });

  it("builds and verifies a SIWS message", () => {
    const key = nacl.sign.keyPair();
    const address = bs58.encode(key.publicKey);
    const message = buildSiwsMessage({
      address,
      nonce: "abc123",
      uri: "https://shillops-web.onrender.com",
      issuedAt: "2026-12-17T19:00:00.000Z"
    });
    expect(parseSiwsAddress(message)).toBe(address);
    expect(parseSiwsNonce(message)).toBe("abc123");
    expect(siwsMessageBoundToApp(message, "https://shillops-web.onrender.com")).toBe(true);
    expect(siwsMessageBoundToApp(message, "https://evil.example")).toBe(false);

    const signature = nacl.sign.detached(new TextEncoder().encode(message), key.secretKey);
    expect(
      verifySolanaMessage({
        address,
        message,
        signature: bs58.encode(signature)
      })
    ).toBe(true);
    expect(
      verifySolanaMessage({
        address,
        message,
        signature: Buffer.from(signature).toString("hex")
      })
    ).toBe(true);
    expect(
      verifySolanaMessage({
        address,
        message: message + " tampered",
        signature: bs58.encode(signature)
      })
    ).toBe(false);
  });
});
