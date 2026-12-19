export type AuditTone = "pass" | "risk" | "unknown";

export type AuditCheck = {
  id: string;
  label: string;
  detail: string;
  tone: AuditTone;
};

export type TokenAudit = {
  source: "goplus" | "none";
  buyTaxPct: number | null;
  sellTaxPct: number | null;
  riskCount: number;
  checks: AuditCheck[];
  message?: string;
};

const EVM_CHAIN_IDS: Record<string, number> = {
  ethereum: 1,
  eth: 1,
  base: 8453,
  bsc: 56,
  arbitrum: 42161,
  polygon: 137,
  avalanche: 43114,
  optimism: 10
};

const auditCache = new Map<string, { at: number; value: TokenAudit }>();
const AUDIT_TTL_MS = 5 * 60_000;

function flag(value: unknown): "0" | "1" | null {
  if (value === "0" || value === 0 || value === false) return "0";
  if (value === "1" || value === 1 || value === true) return "1";
  return null;
}

function statusOf(value: unknown): "0" | "1" | null {
  if (value && typeof value === "object" && "status" in value) {
    return flag((value as { status?: unknown }).status);
  }
  return flag(value);
}

function taxPct(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 1000) / 10;
}

function check(id: string, label: string, detail: string, tone: AuditTone): AuditCheck {
  return { id, label, detail, tone };
}

function riskIfOne(id: string, risky: boolean, passLabel: string, riskLabel: string, passDetail: string, riskDetail: string, known: boolean): AuditCheck {
  if (!known) return check(id, passLabel, "This check did not return a result.", "unknown");
  return risky ? check(id, riskLabel, riskDetail, "risk") : check(id, passLabel, passDetail, "pass");
}

export function auditFromEvm(row: Record<string, unknown>): TokenAudit {
  const buyTaxPct = taxPct(row.buy_tax);
  const sellTaxPct = taxPct(row.sell_tax);
  const checks: AuditCheck[] = [
    riskIfOne("honeypot", flag(row.is_honeypot) === "1", "Not a honeypot", "Honeypot risk", "May not be a honeypot token. No malicious code has been identified in this token.", "This token may be a honeypot. Selling can fail or drain the trade.", flag(row.is_honeypot) != null),
    riskIfOne("proxy", flag(row.is_proxy) === "1", "No Proxy Mechanism", "Proxy contract", "No proxy mechanism found.", "This is a proxy contract. The implementation can be changed.", flag(row.is_proxy) != null),
    riskIfOne("open", flag(row.is_open_source) === "0", "Contract Open-Sourced", "Contract not open-sourced", "The contract is open-source, so the code can be reviewed.", "The contract is not open-source.", flag(row.is_open_source) != null),
    riskIfOne("mint", flag(row.is_mintable) === "1", "Not Mintable", "Mintable", "No minting mechanism found.", "The contract can mint more tokens.", flag(row.is_mintable) != null),
    riskIfOne("whitelist", flag(row.is_whitelisted) === "1", "No Allowlist", "Allowlist found", "No allowlist found.", "An allowlist can restrict who is allowed to trade.", flag(row.is_whitelisted) != null),
    riskIfOne("balance", flag(row.owner_change_balance) === "1", "Balance Not Modifiable", "Balance modifiable", "No evidence the owner can change other wallets' balances.", "The owner can change token balances of other addresses.", flag(row.owner_change_balance) != null),
    riskIfOne("hidden", flag(row.hidden_owner) === "1", "No Hidden Owner Address", "Hidden owner", "No hidden owner address found.", "A hidden owner address was found.", flag(row.hidden_owner) != null),
    riskIfOne("selfdestruct", flag(row.selfdestruct) === "1", "No Self-Destruct", "Self-destruct found", "No self-destruct function found.", "The contract can self-destruct.", flag(row.selfdestruct) != null),
    riskIfOne("gas", flag(row.gas_abuse) === "1", "No gas abuse risk", "Gas abuse risk", "No gas abuse risk detected in the contract.", "The contract may abuse gas fees.", flag(row.gas_abuse) != null || row.gas_abuse == null),
    riskIfOne("sell", flag(row.cannot_sell_all) === "1" || flag(row.cannot_buy) === "1", "No Sell Restriction", "Sell restriction", "Tokens can be sold.", "Buying or selling the full balance may be restricted.", flag(row.cannot_sell_all) != null || flag(row.cannot_buy) != null),
    riskIfOne("taxmod", flag(row.slippage_modifiable) === "1", "Transaction Tax Not Modifiable", "Transaction tax modifiable", "Transaction tax cannot be modified.", "The owner can change the buy or sell tax.", flag(row.slippage_modifiable) != null),
    riskIfOne("personaltax", flag(row.personal_slippage_modifiable) === "1", "Tax Not Modifiable for Specific Addresses", "Address-specific tax", "Tax cannot be set differently for specific addresses.", "The owner can set a different tax for specific addresses.", flag(row.personal_slippage_modifiable) != null),
    riskIfOne("pause", flag(row.transfer_pausable) === "1", "Trading Cannot Be Suspended", "Trading can be paused", "Trading cannot be suspended by the contract.", "The owner can pause trading.", flag(row.transfer_pausable) != null),
    riskIfOne("blacklist", flag(row.is_blacklisted) === "1", "No Blocklist", "Blocklist found", "No blocklist found.", "A blocklist can stop some addresses from trading.", flag(row.is_blacklisted) != null),
    riskIfOne("whale", flag(row.is_anti_whale) === "1", "Trading Amount Not Restricted", "Trading amount restricted", "No restriction on trading amount.", "The contract can limit trade size or holdings.", flag(row.is_anti_whale) != null),
    riskIfOne("maxhold", flag(row.anti_whale_modifiable) === "1", "Max Holding Not Modifiable", "Max holding modifiable", "Maximum transaction limits or maximum holding limits cannot be modified.", "The owner can change maximum holding or transaction limits.", flag(row.anti_whale_modifiable) != null),
    riskIfOne("cooldown", flag(row.trading_cooldown) === "1", "No Cooldown", "Trading cooldown", "No cooldown function found.", "A cooldown can block selling for a period after buying.", flag(row.trading_cooldown) != null),
    riskIfOne("tax", (buyTaxPct ?? 0) > 0 || (sellTaxPct ?? 0) > 0, "No Buy/Sell Tax Detected", "Buy/Sell tax detected", "No buy or sell tax has been detected.", "A buy or sell tax was detected.", buyTaxPct != null || sellTaxPct != null),
    riskIfOne("fake", Boolean(row.fake_token && typeof row.fake_token === "object" && flag((row.fake_token as { value?: unknown }).value) === "1"), "No Token Name Fraud Detected", "Possible fake token", "No signs this token is impersonating a major asset.", "This token may be impersonating another asset.", true)
  ];

  const lpHolders = Array.isArray(row.lp_holders) ? row.lp_holders as Array<Record<string, unknown>> : [];
  if (lpHolders.length) {
    const burned = lpHolders.some((holder) => flag(holder.is_locked) === "1" || /burn|dead|black hole/i.test(String(holder.tag || "")));
    checks.push(burned
      ? check("lp", "LP Burned", "LP ownership looks renounced or locked.", "pass")
      : check("lp", "LP not burned", "LP tokens do not look burned or locked.", "risk"));
  }

  return finishAudit("goplus", buyTaxPct, sellTaxPct, checks);
}

export function auditFromSolana(row: Record<string, unknown>): TokenAudit {
  const fee = row.transfer_fee && typeof row.transfer_fee === "object" ? row.transfer_fee as Record<string, unknown> : {};
  const feePct = taxPct(fee.fee_rate ?? fee.transfer_fee ?? fee.pct);
  const checks: AuditCheck[] = [
    riskIfOne("mint", statusOf(row.mintable) === "1", "Not Mintable", "Mintable", "No minting mechanism found.", "A mint authority can create more tokens.", statusOf(row.mintable) != null),
    riskIfOne("freeze", statusOf(row.freezable) === "1", "No freeze permission found.", "Freeze permission found", "No freeze permission found for this token.", "An authority can freeze token accounts.", statusOf(row.freezable) != null),
    riskIfOne("balance", statusOf(row.balance_mutable_authority) === "1", "Balance Not Modifiable", "Balance modifiable", "No evidence an authority can modify token balances.", "An authority can modify token balances.", statusOf(row.balance_mutable_authority) != null),
    riskIfOne("close", statusOf(row.closable) === "1", "No Self-Destruct", "Closable mint", "The mint cannot be closed by an authority.", "An authority can close this mint.", statusOf(row.closable) != null),
    riskIfOne("meta", statusOf(row.metadata_mutable) === "1", "Metadata Not Modifiable", "Metadata mutable", "Token metadata cannot be changed.", "Token metadata can still be changed.", statusOf(row.metadata_mutable) != null),
    riskIfOne("transfer", flag(row.non_transferable) === "1", "No Sell Restriction", "Non-transferable", "Tokens can be transferred and sold.", "This token is marked non-transferable.", flag(row.non_transferable) != null),
    riskIfOne("hook", Array.isArray(row.transfer_hook) && row.transfer_hook.length > 0, "No Transfer Hook", "Transfer hook found", "No transfer hook found.", "A transfer hook can restrict or tax transfers.", Array.isArray(row.transfer_hook)),
    riskIfOne("fee", (feePct ?? 0) > 0, "No Buy/Sell Tax Detected", "Transfer fee detected", "No transfer fee has been detected.", "A transfer fee was detected.", true),
    riskIfOne("feeauth", statusOf(row.transfer_fee_upgradable) === "1", "Transaction Tax Not Modifiable", "Transfer fee modifiable", "The transfer fee cannot be changed.", "An authority can change the transfer fee.", statusOf(row.transfer_fee_upgradable) != null)
  ];
  return finishAudit("goplus", feePct ?? 0, feePct ?? 0, checks);
}

function finishAudit(source: "goplus", buyTaxPct: number | null, sellTaxPct: number | null, checks: AuditCheck[]): TokenAudit {
  return {
    source,
    buyTaxPct,
    sellTaxPct,
    riskCount: checks.filter((item) => item.tone === "risk").length,
    checks
  };
}

function emptyAudit(message: string): TokenAudit {
  return { source: "none", buyTaxPct: null, sellTaxPct: null, riskCount: 0, checks: [], message };
}

async function fetchJson(url: string): Promise<Record<string, unknown> | null> {
  const res = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(12_000)
  });
  if (!res.ok) return null;
  const body = await res.json();
  return body && typeof body === "object" ? body as Record<string, unknown> : null;
}

function resultRow(body: Record<string, unknown> | null, address: string): Record<string, unknown> | null {
  const result = body?.result;
  if (!result || typeof result !== "object") return null;
  const rows = result as Record<string, unknown>;
  const key = Object.keys(rows).find((item) => item.toLowerCase() === address.toLowerCase()) || Object.keys(rows)[0];
  const row = key ? rows[key] : null;
  return row && typeof row === "object" ? row as Record<string, unknown> : null;
}

export async function fetchTokenAudit(chain: string, address: string): Promise<TokenAudit> {
  const chainKey = chain.toLowerCase();
  const cacheKey = `${chainKey}:${address.toLowerCase()}`;
  const cached = auditCache.get(cacheKey);
  if (cached && Date.now() - cached.at < AUDIT_TTL_MS) return cached.value;

  try {
    let audit: TokenAudit;
    if (chainKey === "solana") {
      const body = await fetchJson(`https://api.gopluslabs.io/api/v1/solana/token_security?contract_addresses=${encodeURIComponent(address)}`);
      const row = resultRow(body, address);
      audit = row ? auditFromSolana(row) : emptyAudit("Coin audit is unavailable for this mint right now.");
    } else if (EVM_CHAIN_IDS[chainKey]) {
      const body = await fetchJson(`https://api.gopluslabs.io/api/v1/token_security/${EVM_CHAIN_IDS[chainKey]}?contract_addresses=${encodeURIComponent(address)}`);
      const row = resultRow(body, address);
      audit = row ? auditFromEvm(row) : emptyAudit("Coin audit is unavailable for this mint right now.");
    } else {
      audit = emptyAudit("Coin audit is not available for this chain yet.");
    }
    auditCache.set(cacheKey, { at: Date.now(), value: audit });
    return audit;
  } catch {
    return emptyAudit("Coin audit is unavailable for this mint right now.");
  }
}
