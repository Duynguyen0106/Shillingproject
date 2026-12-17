"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import BrandMark from "./BrandMark";
import ConnectWalletButton from "./ConnectWalletButton";
import HeaderSearch from "./HeaderSearch";
import { isNavActive } from "../lib/navActive";
import {
  APP_HOME_HREF,
  BOTTOM_NAV,
  DRAWER_EXPLORE,
  DRAWER_OPS,
  DRAWER_SHILL,
  DRAWER_YOU
} from "../lib/navConfig";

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

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (open) document.body.style.overflow = "hidden";
    else document.body.style.overflow = "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
      <nav className="mobile-topbar">
        <BrandMark href={APP_HOME_HREF} showBuff={false} />
        <HeaderSearch className="header-search-mobile" />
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
              <span />
              <span />
              <span />
            </span>
          </button>
        </div>
      </nav>

      {open && <div className="drawer-overlay" onClick={() => setOpen(false)} />}

      <div
        id="mobile-drawer"
        className={`mobile-drawer ${open ? "open" : ""}`}
        role={open ? "dialog" : undefined}
        aria-modal={open ? true : undefined}
        aria-hidden={!open}
        aria-label="Menu"
      >
        <div className="drawer-header">
          <span className="brand-mark-text">menu</span>
          <button className="drawer-close" onClick={() => setOpen(false)} aria-label="Close menu">
            ✕
          </button>
        </div>
        <nav className="drawer-nav">
          <DrawerGroup title="Shill" links={DRAWER_SHILL} pathname={pathname} />
          <DrawerGroup title="You" links={DRAWER_YOU} pathname={pathname} />
          <DrawerGroup title="Explore" links={DRAWER_EXPLORE} pathname={pathname} />
          {showOps && <DrawerGroup title="Lead tools" links={DRAWER_OPS} pathname={pathname} />}
        </nav>
      </div>

      <nav className="mobile-bottom-nav" aria-label="Primary">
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
        <button
          type="button"
          className={`bottom-nav-item ${open ? "active" : ""}`}
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls="mobile-drawer"
        >
          <span className="bottom-nav-icon">≡</span>
          <span className="bottom-nav-label">More</span>
        </button>
      </nav>
    </>
  );
}
