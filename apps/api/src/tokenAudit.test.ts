import { describe, expect, it } from "vitest";
import { auditFromEvm, auditFromSolana } from "./tokenAudit";

describe("coin audit", () => {
  it("maps EVM honeypot, tax, and mint flags", () => {
    const audit = auditFromEvm({
      is_honeypot: "0",
      buy_tax: "0",
      sell_tax: "0.05",
      is_proxy: "0",
      is_open_source: "1",
      is_mintable: "1",
      is_whitelisted: "0",
      owner_change_balance: "0",
      hidden_owner: "0",
      selfdestruct: "0",
      slippage_modifiable: "0",
      personal_slippage_modifiable: "0",
      transfer_pausable: "0",
      is_blacklisted: "0",
      is_anti_whale: "0",
      trading_cooldown: "0"
    });
    expect(audit.buyTaxPct).toBe(0);
    expect(audit.sellTaxPct).toBe(5);
    expect(audit.checks.find((item) => item.id === "honeypot")?.label).toBe("Not a honeypot");
    expect(audit.checks.find((item) => item.id === "honeypot")?.tone).toBe("pass");
    expect(audit.checks.find((item) => item.id === "mint")?.tone).toBe("risk");
    expect(audit.checks.find((item) => item.id === "tax")?.tone).toBe("risk");
    expect(audit.riskCount).toBeGreaterThan(0);
  });

  it("maps Solana mint and freeze authorities", () => {
    const audit = auditFromSolana({
      mintable: { status: "0" },
      freezable: { status: "0" },
      balance_mutable_authority: { status: "0" },
      closable: { status: "0" },
      metadata_mutable: { status: "1" },
      non_transferable: "0",
      transfer_hook: [],
      transfer_fee: {},
      transfer_fee_upgradable: { status: "0" }
    });
    expect(audit.checks.find((item) => item.id === "mint")?.label).toBe("Not Mintable");
    expect(audit.checks.find((item) => item.id === "freeze")?.tone).toBe("pass");
    expect(audit.checks.find((item) => item.id === "meta")?.tone).toBe("risk");
    expect(audit.buyTaxPct).toBe(0);
    expect(audit.sellTaxPct).toBe(0);
  });
});
