/** Shared app navigation — keep labels identical across desktop, bottom tabs, and drawer. */

export type NavLink = {
  href: string;
  label: string;
  mark: string;
};

/** Primary destinations (always in chrome). Shill = community campaigns; KOLs = weekly Top 100. */
export const PRIMARY_NAV: NavLink[] = [
  { href: "/app/feed", label: "Shill", mark: "◆" },
  { href: "/app/kols", label: "KOLs", mark: "◎" },
  { href: "/app", label: "Missions", mark: "▲" },
  { href: "/app/me", label: "Me", mark: "●" },
  { href: "/app/leaderboard", label: "Legends", mark: "★" }
];

/** Mobile bottom tabs — Shill first; KOLs for weekly directory; More opens drawer. */
export const BOTTOM_NAV: NavLink[] = [
  { href: "/app/feed", label: "Shill", mark: "◆" },
  { href: "/app/kols", label: "KOLs", mark: "◎" },
  { href: "/app/me", label: "Me", mark: "●" },
  { href: "/app/leaderboard", label: "Legends", mark: "★" }
];

/** Desktop overflow + drawer secondary links. */
export const MORE_NAV: NavLink[] = [
  { href: "/#find-mint", label: "Find mint", mark: "mint" },
  { href: "/app/discover", label: "Find", mark: "find" },
  { href: "/app/daily-quest", label: "Daily Quest", mark: "quest" },
  { href: "/app/seasons", label: "Seasons", mark: "szn" },
  { href: "/app/notifications", label: "Alerts", mark: "ping" },
  { href: "/app/alliances", label: "Alliances", mark: "ally" },
  { href: "/app/redeem", label: "Redeem", mark: "coin" },
  { href: "/app/referral", label: "Referrals", mark: "ref" },
  { href: "/app/proof-gallery", label: "Gallery", mark: "proof" }
];

export const DRAWER_SHILL: NavLink[] = [
  { href: "/app/feed", label: "Shill", mark: "◆" },
  { href: "/app/kols", label: "KOLs", mark: "◎" },
  { href: "/app", label: "Missions", mark: "▲" },
  { href: "/app/daily-quest", label: "Daily Quest", mark: "⚡" },
  { href: "/app/alliances", label: "Alliances", mark: "◎" }
];

export const DRAWER_YOU: NavLink[] = [
  { href: "/app/me", label: "Me", mark: "●" },
  { href: "/app/redeem", label: "Redeem", mark: "◇" },
  { href: "/app/referral", label: "Referrals", mark: "→" },
  { href: "/app/notifications", label: "Alerts", mark: "!" },
  { href: "/app/proof-gallery", label: "Gallery", mark: "▣" }
];

export const DRAWER_EXPLORE: NavLink[] = [
  { href: "/#find-mint", label: "Find mint", mark: "◎" },
  { href: "/app/discover", label: "Find", mark: "◇" },
  { href: "/app/kols", label: "KOLs", mark: "◎" },
  { href: "/app/leaderboard", label: "Legends", mark: "★" },
  { href: "/app/seasons", label: "Seasons", mark: "◷" }
];

export const DRAWER_OPS: NavLink[] = [
  { href: "/app/admin/dashboard", label: "Ops dashboard", mark: "ops" },
  { href: "/app/admin/mission-builder", label: "Mission Builder", mark: "build" },
  { href: "/app/admin/kol-manager", label: "KOL Manager", mark: "kol" },
  { href: "/app/admin/announcements", label: "Announcements", mark: "ann" },
  { href: "/app/admin/holder-tiers", label: "Holder Tiers", mark: "tier" },
  { href: "/app/proof-queue", label: "Proof Queue", mark: "queue" }
];

/** In-app brand home — raid feed, not marketing landing. */
export const APP_HOME_HREF = "/app/feed";
