import { describe, expect, it } from "vitest";
import { sameWallet } from "./lead";

describe("sameWallet", () => {
  it("compares EVM addresses case-insensitively", () => {
    expect(sameWallet("0xAbC0000000000000000000000000000000000001", "0xabc0000000000000000000000000000000000001")).toBe(true);
  });

  it("compares Solana addresses case-sensitively", () => {
    const a = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
    expect(sameWallet(a, a)).toBe(true);
    expect(sameWallet(a, a.toLowerCase())).toBe(false);
  });
});
