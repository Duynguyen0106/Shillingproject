import AppShell from "./AppShell";
import PWAInit from "./PWAInit";
import "./globals.css";
import type { ReactNode } from "react";

export const metadata = {
  title: "ShillOps",
  description: "Where raiders become legends. Live KOL raids, proved shills, redeemable points.",
  manifest: "/manifest.json",
  appleWebApp: { capable: true, title: "ShillOps", statusBarStyle: "black-translucent" }
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&family=IBM+Plex+Mono:wght@500;600&family=Sora:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
        <link rel="manifest" href="/manifest.json" />
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
        <meta name="theme-color" content="#060b08" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="ShillOps" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      </head>
      <body>
        <AppShell>{children}</AppShell>
        <PWAInit />
      </body>
    </html>
  );
}
