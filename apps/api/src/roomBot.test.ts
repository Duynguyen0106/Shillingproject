import { describe, expect, it, vi } from "vitest";

vi.mock("./communityChat", () => ({
  postSystemChatMessage: vi.fn(async (_prisma: unknown, input: { body: string; kind: string }) => ({
    id: "m1",
    body: input.body,
    kind: input.kind
  }))
}));

import { postSystemChatMessage } from "./communityChat";
import {
  announceBuy,
  announceRaidCleared,
  announceRaidJoined,
  announceRaidProved,
  announceRaidStarted
} from "./roomBot";

const prisma = {} as never;

describe("roomBot announcements", () => {
  it("formats raid started", async () => {
    await announceRaidStarted(prisma, {
      communityId: "c1",
      ticker: "PEPE",
      authorHandle: "kol",
      postId: "p1",
      url: "https://x.com/kol/status/1",
      by: { wallet: "0xabc123456789", displayName: "Ada" },
      rank: 12
    });
    expect(postSystemChatMessage).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        kind: "RAID",
        body: expect.stringContaining("RAID LIVE · @kol · Top #12 · $PEPE")
      })
    );
  });

  it("formats join / prove / clear / buy", async () => {
    await announceRaidJoined(prisma, {
      communityId: "c1",
      postId: "p1",
      url: "https://x.com/a/status/1",
      raider: { wallet: "WalletABCDEFGH", displayName: null },
      liveRaiderCount: 3
    });
    await announceRaidProved(prisma, {
      communityId: "c1",
      postId: "p1",
      url: "https://x.com/a/status/1",
      raider: { wallet: "WalletABCDEFGH", xHandle: "raider" },
      pointsAwarded: 40,
      provedCount: 2
    });
    await announceRaidCleared(prisma, { communityId: "c1", ticker: "PEPE" });
    await announceBuy(prisma, {
      communityId: "c1",
      ticker: "PEPE",
      buyer: "BuyerABCDEFGH",
      amountSol: 12.4,
      amountToken: 2_100_000,
      txSig: "sig"
    });

    const bodies = vi.mocked(postSystemChatMessage).mock.calls.map((c) => String(c[1].body));
    expect(bodies.some((b) => b.includes("joined the raid") && b.includes("3 raider"))).toBe(true);
    expect(bodies.some((b) => b.includes("+40 pts") && b.includes("@raider"))).toBe(true);
    expect(bodies.some((b) => b.includes("Raid ended") && b.includes("$PEPE"))).toBe(true);
    expect(bodies.some((b) => b.includes("BUY") && b.includes("SOL") && b.includes("$PEPE"))).toBe(true);
  });
});
