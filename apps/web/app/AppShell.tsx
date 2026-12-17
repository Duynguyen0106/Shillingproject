"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import BrandMark from "./BrandMark";
import ConnectWalletButton from "./ConnectWalletButton";
import CommunityBanner from "./CommunityBanner";
import HeaderSearch from "./HeaderSearch";
import LiveFeedToasts from "./LiveFeedToasts";
import MobileNav from "./MobileNav";
import NavMoreMenu from "./NavMoreMenu";
import PushOptIn from "./PushOptIn";
import ApiStatusBanner from "./ApiStatusBanner";
import SessionBootstrap from "./SessionBootstrap";
import { APP_HOME_HREF } from "../lib/navConfig";
import { isNavActive } from "../lib/navActive";
import { useOpsAccess } from "../lib/useOpsAccess";

/** Routes that use their own chrome (landing nav, embed widget). */
function usesAppChrome(pathname: string | null): boolean {
  if (!pathname) return true;
  if (pathname === "/") return false;
  if (pathname.startsWith("/embed/")) return false;
  return true;
}

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const showChrome = usesAppChrome(pathname);
  const { showOps } = useOpsAccess();

  return (
    <>
      <SessionBootstrap />
      {showChrome && (
        <>
          <nav className="nav desktop-only" aria-label="Main">
            <BrandMark href={APP_HOME_HREF} />
            <Link
              href="/app/leaderboard"
              className={isNavActive("/app/leaderboard", pathname ?? "") ? "nav-active" : undefined}
            >
              Home
            </Link>
            <Link href="/app/chat" className={isNavActive("/app/chat", pathname ?? "") ? "nav-active" : undefined}>
              Room
            </Link>
            <Link href="/app/me" className={isNavActive("/app/me", pathname ?? "") ? "nav-active" : undefined}>
              Me
            </Link>
            <HeaderSearch className="header-search-desktop" />
            <NavMoreMenu showOps={showOps} />
            <ConnectWalletButton />
          </nav>

          <div className="mobile-only">
            <MobileNav showOps={showOps} />
          </div>
          <div className="mobile-only mobile-body-offset" aria-hidden />

          {/* Hub + Room own their chrome — hide the selected-room strip (it steals fold height on mobile). */}
          {pathname?.startsWith("/c/") ||
          pathname?.startsWith("/app/chat") ||
          pathname?.startsWith("/app/leaderboard") ? null : (
            <CommunityBanner />
          )}
          <ApiStatusBanner />
          {/* Push opt-in is noisy on Room / Home screener — keep fold clean. */}
          {pathname?.startsWith("/app/chat") || pathname?.startsWith("/app/leaderboard") ? null : (
            <PushOptIn />
          )}
        </>
      )}

      <div className={showChrome ? "app-main" : undefined}>{children}</div>

      {showChrome && <LiveFeedToasts />}
      {showChrome && <div className="mobile-only bottom-nav-spacer" aria-hidden />}
    </>
  );
}
