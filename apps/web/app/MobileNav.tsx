"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import BrandMark from "./BrandMark";
import ConnectWalletButton from "./ConnectWalletButton";
import HeaderSearch from "./HeaderSearch";
import { isNavActive } from "../lib/navActive";
import { APP_HOME_HREF, BOTTOM_NAV, DRAWER_OPS, MORE_NAV } from "../lib/navConfig";

function DrawerLinks({
  links,
  pathname,
  title
}: {
  links: Array<{ href: string; label: string; mark: string; hint?: string }>;
  pathname: string | null;
  title?: string;
}) {
  return (
    <div className="drawer-group">
      {title ? <div className="drawer-group-title">{title}</div> : null}
      {links.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className={`drawer-link ${isNavActive(l.href, pathname ?? "") ? "active" : ""}`}
        >
          <span className="drawer-copy">
            <span className="drawer-label">{l.label}</span>
            {l.hint ? <span className="drawer-hint">{l.hint}</span> : null}
          </span>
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
        </div>
      </nav>

      {open && <div className="drawer-overlay" onClick={() => setOpen(false)} />}

      <div
        id="mobile-drawer"
        className={`mobile-drawer ${open ? "open" : ""}`}
        role={open ? "dialog" : undefined}
        aria-modal={open ? true : undefined}
        aria-hidden={!open}
        aria-label="More"
      >
        <div className="drawer-header">
          <span className="brand-mark-text">more</span>
          <button className="drawer-close" onClick={() => setOpen(false)} aria-label="Close menu">
            ✕
          </button>
        </div>
        <nav className="drawer-nav">
          <DrawerLinks links={MORE_NAV} pathname={pathname} />
          {showOps && <DrawerLinks title="Lead tools" links={DRAWER_OPS} pathname={pathname} />}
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
