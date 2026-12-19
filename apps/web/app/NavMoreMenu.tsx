"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { isNavActive } from "../lib/navActive";
import { DRAWER_OPS, MORE_NAV } from "../lib/navConfig";

export default function NavMoreMenu({ showOps = false }: { showOps?: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const path = pathname ?? "";
  const moreActive =
    MORE_NAV.some((l) => isNavActive(l.href, path)) ||
    (showOps && (path.startsWith("/app/admin") || DRAWER_OPS.some((l) => isNavActive(l.href, path))));

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className={`nav-more ${open ? "open" : ""}`} ref={rootRef}>
      <button
        type="button"
        className={`nav-more-trigger ${moreActive ? "nav-active" : ""}`}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((value) => !value)}
      >
        More
      </button>
      {open && (
        <div className="nav-more-menu" role="menu">
          {MORE_NAV.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              role="menuitem"
              className={isNavActive(link.href, pathname ?? "") ? "nav-active" : undefined}
              onClick={() => setOpen(false)}
            >
              <span className="nav-more-label">{link.label}</span>
              {link.hint ? <span className="nav-more-hint">{link.hint}</span> : null}
            </Link>
          ))}
          {showOps && (
            <>
              <div className="nav-more-group" role="presentation">
                Lead tools
              </div>
              {DRAWER_OPS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  role="menuitem"
                  className={isNavActive(link.href, pathname ?? "") ? "nav-active" : undefined}
                  onClick={() => setOpen(false)}
                >
                  <span className="nav-more-label">{link.label}</span>
                </Link>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
