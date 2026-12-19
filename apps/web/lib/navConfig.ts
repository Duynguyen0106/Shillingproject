/** Shared app navigation — keep labels identical across desktop, bottom tabs, and drawer. */

export type NavLink = {
  href: string;
  label: string;
  mark: string;
  hint?: string;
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
 * Keep this short: Home / Room / Me stay in primary tabs.
 * Coin search lives in the header Paste CA control.
 */
export const MORE_NAV: NavLink[] = [
  { href: "/app/kols", label: "KOLs", mark: "KOL", hint: "Top 100 accounts to watch" },
  { href: "/app/notifications", label: "Alerts", mark: "!", hint: "Proofs, raids, and announcements" }
];

/** Account and community pages that used to crowd the More column. */
export const ME_SHORTCUTS: NavLink[] = [
  { href: "/app/redeem", label: "Redeem", mark: "RDM", hint: "Turn points into a claim" },
  { href: "/app/referral", label: "Referrals", mark: "REF", hint: "Invite friends" },
  { href: "/app/proof-gallery", label: "Gallery", mark: "GAL", hint: "Verified community proofs" },
  { href: "/app/seasons", label: "Seasons", mark: "SZN", hint: "Season ranks for this coin" },
  { href: "/app/alliances", label: "Alliances", mark: "ALY", hint: "Raid with another community" }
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
