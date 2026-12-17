import { describe, expect, it } from "vitest";
import { bubblemapsChainId, bubblemapsUrl } from "./holders";

describe("bubblemaps helpers", () => {
  it("maps app chain ids to Bubblemaps chain ids", () => {
    expect(bubblemapsChainId("ethereum")).toBe("eth");
    expect(bubblemapsChainId("solana")).toBe("solana");
    expect(bubblemapsChainId("base")).toBe("base");
    expect(bubblemapsChainId("unknown-chain")).toBeNull();
  });

  it("builds an iframe URL with partner id", () => {
    const url = bubblemapsUrl("solana", "So11111111111111111111111111111111111111112", "demo");
    expect(url).toContain("iframe.bubblemaps.io/map");
    expect(url).toContain("chain=solana");
    expect(url).toContain("partnerId=demo");
  });
});
