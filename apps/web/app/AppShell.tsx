"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import BrandMark from "./BrandMark";
import ConnectWalletButton from "./ConnectWalletButton";
import CommunityBanner from "./CommunityBanner";
import LiveFeedToasts from "./LiveFeedToasts";
import MobileNav from "./MobileNav";
import NavFeedLink from "./NavFeedLink";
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
            <NavFeedLink />
            <Link href="/app/kols" className={isNavActive("/app/kols", pathname ?? "") ? "nav-active" : undefined}>
              KOLs
            </Link>
            <Link href="/app" className={isNavActive("/app", pathname ?? "") ? "nav-active" : undefined}>
              Missions
            </Link>
            <Link href="/app/me" className={isNavActive("/app/me", pathname ?? "") ? "nav-active" : undefined}>
              Me
            </Link>
            <Link
              href="/app/discover"
              className={isNavActive("/app/discover", pathname ?? "") ? "nav-active" : undefined}
            >
              Trend
            </Link>
            <Link
              href="/app/leaderboard"
              className={isNavActive("/app/leaderboard", pathname ?? "") ? "nav-active" : undefined}
            >
              Legends
            </Link>
            <NavMoreMenu showOps={showOps} />
            <ConnectWalletButton />
          </nav>

          <div className="mobile-only">
            <MobileNav showOps={showOps} />
          </div>
          <div className="mobile-only mobile-body-offset" aria-hidden />

          <CommunityBanner />
          <ApiStatusBanner />
          <PushOptIn />
        </>
      )}

      <div className={showChrome ? "app-main" : undefined}>{children}</div>

      {showChrome && <LiveFeedToasts />}
      {showChrome && <div className="mobile-only bottom-nav-spacer" aria-hidden />}
    </>
  );
}
