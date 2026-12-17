import { Bricolage_Grotesque, IBM_Plex_Mono, Sora } from "next/font/google";
import AppShell from "./AppShell";
import PWAInit from "./PWAInit";
import "./globals.css";
import type { ReactNode } from "react";

const display = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
  axes: ["opsz"]
});

const body = Sora({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
  weight: ["400", "500", "600", "700"]
});

const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
  weight: ["500", "600"]
});

export const metadata = {
  title: "ShillOps Buff",
  description: "Where raiders get buff. Live KOL raids, proved shills, points that can redeem when configured.",
  manifest: "/manifest.json",
  appleWebApp: { capable: true, title: "ShillOps Buff", statusBarStyle: "black-translucent" }
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <head>
        <link rel="manifest" href="/manifest.json" />
        <link rel="icon" href="/logo-buff.png" type="image/png" />
        <link rel="apple-touch-icon" href="/icon-192.png" />
        <meta name="theme-color" content="#07090a" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="ShillOps Buff" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      </head>
      <body>
        <AppShell>{children}</AppShell>
        <PWAInit />
      </body>
    </html>
  );
}
