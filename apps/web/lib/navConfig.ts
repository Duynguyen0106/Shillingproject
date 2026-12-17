/** Shared app navigation — keep labels identical across desktop, bottom tabs, and drawer. */

export type NavLink = {
  href: string;
  label: string;
  mark: string;
};

/** Primary destinations. Board = trending + legends. Room = coin + chat + shill. */
export const PRIMARY_NAV: NavLink[] = [
  { href: "/app/discover", label: "Find", mark: "◇" },
  { href: "/app/chat", label: "Room", mark: "◈" },
  { href: "/app/feed", label: "Shill", mark: "◆" },
  { href: "/app/me", label: "Me", mark: "●" },
  { href: "/app/leaderboard", label: "Board", mark: "★" }
];

/** Mobile bottom tabs — Find → Room → Shill → Board. */
export const BOTTOM_NAV: NavLink[] = [
  { href: "/app/discover", label: "Find", mark: "◇" },
  { href: "/app/chat", label: "Room", mark: "◈" },
  { href: "/app/feed", label: "Shill", mark: "◆" },
  { href: "/app/leaderboard", label: "Board", mark: "★" }
];

/** Desktop overflow + drawer secondary links. */
export const MORE_NAV: NavLink[] = [
  { href: "/app/kols", label: "KOLs", mark: "kols" },
  { href: "/app", label: "Missions", mark: "missions" },
  { href: "/app/daily-quest", label: "Daily Quest", mark: "quest" },
  { href: "/app/seasons", label: "Seasons", mark: "szn" },
  { href: "/app/notifications", label: "Alerts", mark: "ping" },
  { href: "/app/alliances", label: "Alliances", mark: "ally" },
  { href: "/app/redeem", label: "Redeem", mark: "coin" },
  { href: "/app/referral", label: "Referrals", mark: "ref" },
  { href: "/app/proof-gallery", label: "Gallery", mark: "proof" }
];

export const DRAWER_SHILL: NavLink[] = [
  { href: "/app/discover", label: "Find", mark: "◇" },
  { href: "/app/chat", label: "Room", mark: "◈" },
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
  { href: "/app/discover", label: "Find", mark: "◇" },
  { href: "/app/chat", label: "Room", mark: "◈" },
  { href: "/app/kols", label: "KOLs", mark: "◎" },
  { href: "/app/leaderboard", label: "Board", mark: "★" },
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

/** After join, land in the community room (coin + chat + shill). */
export const APP_HOME_HREF = "/app/chat";
