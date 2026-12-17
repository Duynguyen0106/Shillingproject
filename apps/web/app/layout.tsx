import { Bricolage_Grotesque, IBM_Plex_Mono, Sora } from "next/font/google";
import AppShell from "./AppShell";
import PWAInit from "./PWAInit";
import "./globals.css";
import type { ReactNode } from "react";

const display = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
  weight: ["500", "700", "800"]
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
  title: "ShillOps",
  description: "Where raiders become legends. Live KOL raids, proved shills, points that can redeem when configured.",
  manifest: "/manifest.json",
  appleWebApp: { capable: true, title: "ShillOps", statusBarStyle: "black-translucent" }
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <head>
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
