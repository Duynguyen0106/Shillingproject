import { describe, expect, it } from "vitest";
import {
  parseBuyFromSignalMetadata,
  parseHeliusBuyCandidates,
  passesBuyThreshold
} from "./buys";

describe("parseBuyFromSignalMetadata", () => {
  it("reads buyer + tx from whale metadata", () => {
    const buy = parseBuyFromSignalMetadata(
      {
        buyer: "AbcDefGhijkLmnoPqrsTuvWxyz111111111",
        txSig: "5txSignatureExample",
        amountSol: 12.5,
        amountToken: 2_100_000,
        amountUsd: 1800
      },
      null
    );
    expect(buy).toMatchObject({
      buyer: "AbcDefGhijkLmnoPqrsTuvWxyz111111111",
      txSig: "5txSignatureExample",
      side: "buy",
      amountSol: 12.5,
      amountUsd: 1800
    });
  });

  it("returns null without buyer/tx", () => {
    expect(parseBuyFromSignalMetadata({ token: "PEPE" }, null)).toBeNull();
  });
});

describe("passesBuyThreshold", () => {
  it("passes when usd meets min", () => {
    expect(
      passesBuyThreshold(
        { txSig: "t", buyer: "b", side: "buy", amountUsd: 60 },
        50
      )
    ).toBe(true);
  });

  it("rejects small usd buys", () => {
    expect(
      passesBuyThreshold(
        { txSig: "t", buyer: "b", side: "buy", amountUsd: 10 },
        50
      )
    ).toBe(false);
  });

  it("uses sol proxy when usd missing", () => {
    expect(
      passesBuyThreshold(
        { txSig: "t", buyer: "b", side: "buy", amountSol: 0.2 },
        50
      )
    ).toBe(false);
    expect(
      passesBuyThreshold(
        { txSig: "t", buyer: "b", side: "buy", amountSol: 1 },
        50
      )
    ).toBe(true);
  });
});

describe("parseHeliusBuyCandidates", () => {
  const mint = "So11111111111111111111111111111111111111112";

  it("extracts inbound mint transfers as buys", () => {
    const buys = parseHeliusBuyCandidates(
      [
        {
          signature: "sig111",
          tokenTransfers: [
            {
              mint,
              toUserAccount: "BuyerWallet111",
              fromUserAccount: "Pool111",
              tokenAmount: 500000
            }
          ],
          nativeTransfers: [
            {
              fromUserAccount: "BuyerWallet111",
              toUserAccount: "Pool111",
              amount: 1_500_000_000
            }
          ]
        }
      ],
      mint
    );
    expect(buys).toHaveLength(1);
    expect(buys[0]).toMatchObject({
      buyer: "BuyerWallet111",
      side: "buy",
      amountToken: 500000,
      amountSol: 1.5
    });
    expect(buys[0].txSig.startsWith("sig111:")).toBe(true);
  });

  it("ignores other mints", () => {
    const buys = parseHeliusBuyCandidates(
      [
        {
          signature: "sig222",
          tokenTransfers: [
            {
              mint: "OtherMint111",
              toUserAccount: "BuyerWallet111",
              tokenAmount: 1
            }
          ]
        }
      ],
      mint
    );
    expect(buys).toHaveLength(0);
  });
});
