/** Shared app navigation — keep labels identical across desktop, bottom tabs, and drawer. */

export type NavLink = {
  href: string;
  label: string;
  mark: string;
};

/** Primary destinations. Home = trending; Room = coin community; Me = profile. */
export const PRIMARY_NAV: NavLink[] = [
  { href: "/app/leaderboard", label: "Home", mark: "★" },
  { href: "/app/chat", label: "Room", mark: "◈" },
  { href: "/app/me", label: "Me", mark: "●" }
];

/** Mobile bottom tabs — same as primary (More opens the drawer). */
export const BOTTOM_NAV: NavLink[] = PRIMARY_NAV;

/**
 * Secondary links for desktop More + mobile drawer.
 * Do not include Home / Room / Me — those live in primary / bottom tabs.
 */
export const MORE_NAV: NavLink[] = [
  { href: "/app/discover", label: "Find coin", mark: "◇" },
  { href: "/app/kols", label: "KOLs", mark: "◎" },
  { href: "/app/notifications", label: "Alerts", mark: "!" },
  { href: "/app/redeem", label: "Redeem", mark: "◇" },
  { href: "/app/referral", label: "Referrals", mark: "→" },
  { href: "/app/seasons", label: "Seasons", mark: "◷" },
  { href: "/app/alliances", label: "Alliances", mark: "◎" },
  { href: "/app/proof-gallery", label: "Gallery", mark: "▣" }
];

/** Lead / admin tools — only when ops access is granted. */
export const DRAWER_OPS: NavLink[] = [
  { href: "/app/admin/dashboard", label: "Ops dashboard", mark: "ops" },
  { href: "/app/admin/mission-builder", label: "Mission Builder", mark: "build" },
  { href: "/app/admin/kol-manager", label: "KOL Manager", mark: "kol" },
  { href: "/app/admin/announcements", label: "Announcements", mark: "ann" },
  { href: "/app/admin/holder-tiers", label: "Holder Tiers", mark: "tier" },
  { href: "/app/proof-queue", label: "Proof Queue", mark: "queue" }
];

/** App brand home — top trending coins. */
export const APP_HOME_HREF = "/app/leaderboard";
