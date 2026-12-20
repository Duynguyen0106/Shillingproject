/** Server-side room text filter. Blocks slurs and direct harassment, not ordinary coin-room slang. */

const BLOCKED = [
  "nigger",
  "nigga",
  "faggot",
  "retard",
  "kike",
  "chink",
  "spic",
  "tranny",
  "kill yourself",
  "kys",
  "rape you",
  "i will rape"
];

function normalizeRoomText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/(.)\1{2,}/g, "$1$1")
    .replace(/\s+/g, " ")
    .trim();
}

function collapsedRepeats(text: string): string {
  return text.replace(/(.)\1+/g, "$1");
}

function hitsBlocked(text: string): boolean {
  const padded = ` ${text} `;
  return BLOCKED.some((term) => {
    const needle = collapsedRepeats(term);
    return padded.includes(` ${term} `) || padded.includes(` ${needle} `) || (term.includes(" ") && padded.includes(term));
  });
}

export function roomTextBlocked(raw: string): boolean {
  const text = normalizeRoomText(raw);
  if (!text) return false;
  return hitsBlocked(text) || hitsBlocked(collapsedRepeats(text));
}

export function roomTextBlockReason(): string {
  return "That language is not allowed in the room.";
}
