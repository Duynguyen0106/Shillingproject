import { describe, expect, it, vi } from "vitest";

vi.mock("./kolWeek", () => ({
  isoWeekKey: () => "2026-W51",
  listWeeklyKols: async () => ({
    weekKey: "2026-W51",
    kols: [
      { handle: "whale", rank: 1, followers: 100000 },
      { handle: "alpha", rank: 2, followers: 50000 }
    ]
  })
}));

vi.mock("./xfeed", () => ({
  mentionMatches: (text: string, ticker?: string | null) =>
    Boolean(ticker && text.toLowerCase().includes(String(ticker).toLowerCase()))
}));

import { listRaidTargets } from "./raidTargets";

describe("listRaidTargets", () => {
  it("prefers Top 100 feed posts and mint-mention global posts", async () => {
    const prisma = {
      feedPost: {
        findMany: vi.fn(async () => [
          {
            id: "fp1",
            url: "https://x.com/whale/status/1",
            authorHandle: "whale",
            text: "$DEMO looking heavy",
            authorFollowers: 100000,
            postedAt: new Date("2026-12-17T12:00:00Z")
          }
        ])
      },
      globalKolPost: {
        findMany: vi.fn(async () => [
          {
            id: "gp1",
            url: "https://x.com/alpha/status/2",
            authorHandle: "alpha",
            text: "random thoughts",
            authorFollowers: 50000,
            postedAt: new Date("2026-12-17T11:00:00Z"),
            globalKol: { rank: 2, followers: 50000 }
          },
          {
            id: "gp2",
            url: "https://x.com/alpha/status/3",
            authorHandle: "alpha",
            text: "buying DEMO now",
            authorFollowers: 50000,
            postedAt: new Date("2026-12-17T10:00:00Z"),
            globalKol: { rank: 2, followers: 50000 }
          }
        ])
      }
    };

    const pack = await listRaidTargets(prisma as never, { id: "c1", ticker: "DEMO", contractAddress: null }, { limit: 10 });
    expect(pack.weekKey).toBe("2026-W51");
    expect(pack.targets[0]?.feedPostId).toBe("fp1");
    expect(pack.targets[0]?.mentionsMint).toBe(true);
    const mention = pack.targets.find((t) => t.globalKolPostId === "gp2");
    expect(mention?.mentionsMint).toBe(true);
  });
});
