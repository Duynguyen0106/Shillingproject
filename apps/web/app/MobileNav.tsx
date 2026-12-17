"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import ConnectWalletButton from "./ConnectWalletButton";
import { isNavActive } from "../lib/navActive";

const RAID_LINKS = [
  { href: "/app/feed", label: "Raid Feed", mark: "feed" },
  { href: "/app", label: "Missions", mark: "raid" },
  { href: "/app/daily-quest", label: "Daily Quest", mark: "quest" },
  { href: "/app/alliances", label: "Alliances", mark: "ally" },
];

const ME_LINKS = [
  { href: "/app/me", label: "My Ops", mark: "me" },
  { href: "/app/redeem", label: "Redeem", mark: "coin" },
  { href: "/app/referral", label: "Referrals", mark: "ref" },
  { href: "/app/notifications", label: "Alerts", mark: "ping" },
  { href: "/app/proof-gallery", label: "Gallery", mark: "proof" },
];

const COMPETE_LINKS = [
  { href: "/app/discover", label: "Find", mark: "find" },
  { href: "/app/leaderboard", label: "Legends", mark: "board" },
  { href: "/app/seasons", label: "Seasons", mark: "szn" },
];

const LEAD_LINKS = [
  { href: "/app/admin/dashboard", label: "Ops dashboard", mark: "ops" },
  { href: "/app/admin/mission-builder", label: "Mission Builder", mark: "build" },
  { href: "/app/admin/kol-manager", label: "KOL Manager", mark: "kol" },
  { href: "/app/admin/announcements", label: "Announcements", mark: "ann" },
  { href: "/app/admin/holder-tiers", label: "Holder Tiers", mark: "tier" },
  { href: "/app/proof-queue", label: "Proof Queue", mark: "queue" },
];

const BOTTOM_NAV = [
  { href: "/app/feed", label: "Feed", mark: "◆" },
  { href: "/app", label: "Raids", mark: "▲" },
  { href: "/app/me", label: "Me", mark: "●" },
  { href: "/app/discover", label: "Find", mark: "◇" },
];

function DrawerGroup({
  title,
  links,
  pathname
}: {
  title: string;
  links: Array<{ href: string; label: string; mark: string }>;
  pathname: string | null;
}) {
  return (
    <div className="drawer-group">
      <div className="drawer-group-title">{title}</div>
      {links.map((l) => (
        <Link
          key={l.href}
          href={l.href}
              className={`drawer-link ${isNavActive(l.href, pathname ?? "") ? "active" : ""}`}
        >
          <span className="drawer-icon">{l.mark}</span>
          {l.label}
        </Link>
      ))}
    </div>
  );
}

export default function MobileNav({ showOps = false }: { showOps?: boolean }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => { setOpen(false); }, [pathname]);

  useEffect(() => {
    if (open) document.body.style.overflow = "hidden";
    else document.body.style.overflow = "";
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  return (
    <>
      <nav className="mobile-topbar">
        <Link href="/" className="brand-mark">
          <span className="brand-mark-glyph" aria-hidden />
          <span className="brand-mark-text">
            shill<span className="brand-mark-accent">ops</span>
          </span>
        </Link>
        <div className="mobile-topbar-actions">
          <ConnectWalletButton compact />
          <button
            className="hamburger-btn"
            onClick={() => setOpen((o) => !o)}
            aria-label="Menu"
            aria-expanded={open}
            aria-controls="mobile-drawer"
          >
            <span className={`hamburger-icon ${open ? "open" : ""}`}>
              <span /><span /><span />
            </span>
          </button>
        </div>
      </nav>

      {open && <div className="drawer-overlay" onClick={() => setOpen(false)} />}

      <div id="mobile-drawer" className={`mobile-drawer ${open ? "open" : ""}`}>
        <div className="drawer-header">
          <span className="brand-mark-text">menu</span>
          <button className="drawer-close" onClick={() => setOpen(false)} aria-label="Close menu">✕</button>
        </div>
        <nav className="drawer-nav">
          <DrawerGroup title="Raid" links={RAID_LINKS} pathname={pathname} />
          <DrawerGroup title="You" links={ME_LINKS} pathname={pathname} />
          <DrawerGroup title="Compete" links={COMPETE_LINKS} pathname={pathname} />
          {showOps && <DrawerGroup title="Lead tools" links={LEAD_LINKS} pathname={pathname} />}
        </nav>
      </div>

      <nav className="mobile-bottom-nav">
        {BOTTOM_NAV.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className={`bottom-nav-item ${isNavActive(l.href, pathname ?? "") ? "active" : ""}`}
          >
            <span className="bottom-nav-icon">{l.mark}</span>
            <span className="bottom-nav-label">{l.label}</span>
          </Link>
        ))}
        <button className="bottom-nav-item" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <span className="bottom-nav-icon">≡</span>
          <span className="bottom-nav-label">More</span>
        </button>
      </nav>
    </>
  );
}
