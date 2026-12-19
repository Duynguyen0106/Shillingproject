export type BuffAskFacts = {
  ticker?: string | null;
  priceUsd?: string | null;
  priceChange5m?: number | null;
  priceChange1h?: number | null;
  priceChange6h?: number | null;
  priceChange24h?: number | null;
  liquidityUsd?: number | null;
  volume5mUsd?: number | null;
  volume1hUsd?: number | null;
  volume6hUsd?: number | null;
  volume24hUsd?: number | null;
  buys1h?: number | null;
  sells1h?: number | null;
  buys24h?: number | null;
  sells24h?: number | null;
  top10Pct?: number | null;
  topHolderPct?: number | null;
  topHolderLabel?: string | null;
  auditRisks?: string[];
  auditAvailable?: boolean;
  mentionCount?: number | null;
  kolMentionCount?: number | null;
  mentionSearch?: string | null;
};

export type BuffBrief = {
  headline: string;
  summary: string;
  questions: string[];
};

function pct(value: number | null | undefined): string | null {
  if (typeof value !== "number" || Number.isNaN(value)) return null;
  return `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function usd(value: number | null | undefined): string | null {
  if (typeof value !== "number" || Number.isNaN(value)) return null;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(value >= 10 ? 0 : 2)}`;
}

function count(value: number | null | undefined): string | null {
  if (typeof value !== "number" || Number.isNaN(value)) return null;
  return String(Math.round(value));
}

function coinName(facts: BuffAskFacts): string {
  const ticker = (facts.ticker || "").replace(/^\$/, "").trim();
  return ticker ? `$${ticker}` : "This coin";
}

export function buildBuffBrief(facts: BuffAskFacts): BuffBrief {
  const name = coinName(facts);
  const h1 = facts.priceChange1h;
  const h24 = facts.priceChange24h;
  let headline = `${name} market read`;
  if (typeof h1 === "number" && typeof h24 === "number") {
    if (h1 > 0 && h24 < 0) headline = "Short rebound inside a 24h decline";
    else if (h1 < 0 && h24 > 0) headline = "Pullback inside a 24h gain";
    else if (h1 > 0 && h24 > 0) headline = "Price is up over the last hour and day";
    else if (h1 < 0 && h24 < 0) headline = "Price is down over the last hour and day";
    else headline = "Price is little changed across the last hour and day";
  } else if (typeof h24 === "number") {
    headline = h24 > 0 ? "Price is up over the last day" : h24 < 0 ? "Price is down over the last day" : "Price is flat over the last day";
  }

  const bits: string[] = [];
  if (pct(h1) && count(facts.buys1h) && count(facts.sells1h)) {
    const lead = (facts.buys1h ?? 0) === (facts.sells1h ?? 0)
      ? "buys and sells are even"
      : (facts.buys1h ?? 0) > (facts.sells1h ?? 0)
        ? "buys lead sells"
        : "sells lead buys";
    bits.push(`Over the last hour ${name} is ${pct(h1)}, and ${lead} (${count(facts.buys1h)} buys, ${count(facts.sells1h)} sells).`);
  } else if (pct(h1)) {
    bits.push(`Over the last hour ${name} is ${pct(h1)}.`);
  }
  if (pct(h24)) bits.push(`The 24h change is ${pct(h24)}.`);
  if (usd(facts.volume1hUsd)) bits.push(`1h volume is ${usd(facts.volume1hUsd)}.`);
  if (typeof facts.top10Pct === "number" && facts.top10Pct > 0) {
    bits.push(`The 10 largest listed holders hold ${facts.top10Pct.toFixed(1)}%.`);
  }
  if (facts.auditRisks?.length) {
    bits.push(`The coin audit flagged ${facts.auditRisks.length} risk${facts.auditRisks.length === 1 ? "" : "s"}: ${facts.auditRisks.slice(0, 3).join(", ")}.`);
  } else if (facts.auditAvailable) {
    bits.push("The coin audit did not flag a contract risk.");
  }

  const questions = [
    typeof h1 === "number" && typeof h24 === "number"
      ? `Is the 1h move of ${pct(h1)} a turn, or still inside the 24h change of ${pct(h24)}?`
      : `What is the latest price move for ${name}?`,
    typeof facts.top10Pct === "number"
      ? `How concentrated are the holders of ${name}?`
      : `What do we know about ${name} holders?`,
    facts.auditAvailable
      ? `What did the coin audit find for ${name}?`
      : `Who has posted about ${name} on X?`
  ];

  return {
    headline,
    summary: bits.join(" ") || `Buff AI only answers from the market, holder, audit, and stored X facts on this page.`,
    questions
  };
}

function includesAny(text: string, words: string[]): boolean {
  return words.some((word) => text.includes(word));
}

export function answerBuffQuestion(question: string, facts: BuffAskFacts): string {
  const q = question.trim().toLowerCase();
  const name = coinName(facts);
  if (!q) return "Ask about price, buys and sells, holders, the coin audit, or stored X mentions.";

  if (includesAny(q, ["audit", "honeypot", "mint", "freeze", "tax", "security", "rug", "safe", "risk"])) {
    if (!facts.auditAvailable) return `The coin audit for ${name} is unavailable right now.`;
    if (!facts.auditRisks?.length) return `The coin audit for ${name} did not flag a contract risk. This is a GoPlus check, not a guarantee.`;
    return `The coin audit for ${name} flagged: ${facts.auditRisks.join(", ")}. This is a GoPlus check, not a guarantee.`;
  }

  if (includesAny(q, ["holder", "wallet", "concentrat", "supply", "whale"])) {
    if (typeof facts.top10Pct !== "number") return `Holder concentration for ${name} is unavailable right now.`;
    const top = facts.topHolderPct != null
      ? ` The largest listed holder${facts.topHolderLabel ? ` (${facts.topHolderLabel})` : ""} holds ${facts.topHolderPct.toFixed(2)}%.`
      : "";
    return `The 10 largest listed holders of ${name} hold ${facts.top10Pct.toFixed(1)}%.${top} Wallet buy history and unrealized PnL are not on file.`;
  }

  if (includesAny(q, ["kol", "mention", "tweet", "posted", " on x", "twitter"])) {
    if (facts.mentionCount == null) return `Stored X mentions for ${name} are unavailable right now.`;
    const search = facts.mentionSearch === "failed" || facts.mentionSearch === "none"
      ? " Live X search is unavailable, so this count is only posts already stored in ShillBuff."
      : "";
    return `${name} has ${facts.mentionCount} stored X mention${facts.mentionCount === 1 ? "" : "s"}, including ${facts.kolMentionCount ?? 0} from watched KOLs.${search}`;
  }

  if (includesAny(q, ["liquid"])) {
    return usd(facts.liquidityUsd)
      ? `${name} liquidity is ${usd(facts.liquidityUsd)}.`
      : `Liquidity for ${name} is unavailable right now.`;
  }

  if (includesAny(q, ["buy", "sell", "volume", "flow", "trade"])) {
    const parts = [
      count(facts.buys1h) && count(facts.sells1h) ? `Last hour: ${count(facts.buys1h)} buys and ${count(facts.sells1h)} sells` : null,
      count(facts.buys24h) && count(facts.sells24h) ? `24h: ${count(facts.buys24h)} buys and ${count(facts.sells24h)} sells` : null,
      usd(facts.volume1hUsd) ? `1h volume ${usd(facts.volume1hUsd)}` : null,
      usd(facts.volume24hUsd) ? `24h volume ${usd(facts.volume24hUsd)}` : null
    ].filter(Boolean);
    return parts.length
      ? `${name} trade counts are ${parts.join(". ")}. These are transaction counts, not dollar net flow.`
      : `Buy and sell counts for ${name} are unavailable right now.`;
  }

  if (includesAny(q, ["price", "rebound", "pump", "dump", "1h", "24h", "5m", "hour", "turn", "decline", "gain"])) {
    const windows = [
      pct(facts.priceChange5m) ? `5m ${pct(facts.priceChange5m)}` : null,
      pct(facts.priceChange1h) ? `1h ${pct(facts.priceChange1h)}` : null,
      pct(facts.priceChange6h) ? `6h ${pct(facts.priceChange6h)}` : null,
      pct(facts.priceChange24h) ? `24h ${pct(facts.priceChange24h)}` : null
    ].filter(Boolean);
    if (!windows.length) return `Price changes for ${name} are unavailable right now.`;
    const brief = buildBuffBrief(facts);
    return `${name} is at ${facts.priceUsd ? `$${facts.priceUsd}` : "an unknown price"}. ${windows.join(", ")}. ${brief.summary}`;
  }

  const brief = buildBuffBrief(facts);
  return `${brief.headline}. ${brief.summary} Ask about price, buys and sells, holders, the coin audit, or stored X mentions.`;
}
