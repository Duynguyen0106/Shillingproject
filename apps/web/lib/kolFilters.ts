export type KolDirectoryKind = "person" | "org";

export type KolDirectoryFilters = {
  q?: string;
  kind?: "all" | KolDirectoryKind;
  minFollowers?: number;
  verifiedOnly?: boolean;
  activeThisWeek?: boolean;
  minAttention?: number;
  statsReady?: boolean;
  /** When false, verified / activity chips must not hide the whole list. */
  qualityReady?: boolean;
};

export type KolDirectoryRow = {
  handle: string;
  displayName?: string | null;
  bio?: string | null;
  followers?: number | null;
  verified?: boolean | null;
  kind?: string | null;
  attentionScore?: number | null;
  posts7d?: number | null;
};

export function filterKolDirectory<T extends KolDirectoryRow>(
  kols: T[],
  filters: KolDirectoryFilters = {}
): T[] {
  const q = filters.q?.replace(/^@/, "").toLowerCase().trim() || "";
  const kind = filters.kind === "person" || filters.kind === "org" ? filters.kind : "all";
  const minFollowers = Math.max(0, filters.minFollowers ?? 0);
  const minAttention = Math.max(0, filters.minAttention ?? 0);
  const statsReady = filters.statsReady !== false;
  const qualityReady = filters.qualityReady !== false;

  return kols.filter((kol) => {
    if (q) {
      const hay = `${kol.handle} ${kol.displayName || ""} ${kol.bio || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (kind !== "all" && (kol.kind === "org" ? "org" : "person") !== kind) return false;
    if (statsReady && minFollowers > 0 && (kol.followers ?? 0) < minFollowers) return false;
    if (qualityReady && filters.verifiedOnly && !kol.verified) return false;
    if (qualityReady && filters.activeThisWeek && (kol.posts7d ?? 0) <= 0) return false;
    if (minAttention > 0 && (kol.attentionScore ?? 0) < minAttention) return false;
    return true;
  });
}
