import localFont from "next/font/local";
import AppShell from "./AppShell";
import PWAInit from "./PWAInit";
import "./globals.css";
import type { ReactNode } from "react";

// Local fonts — avoid next/font Google fetch failures inside Docker/CI builds.
const display = localFont({
  src: "../fonts/bricolage-grotesque-latin-wght.woff2",
  variable: "--font-display",
  display: "swap",
  weight: "200 800"
});

const body = localFont({
  src: [
    { path: "../fonts/sora-400.woff2", weight: "400", style: "normal" },
    { path: "../fonts/sora-500.woff2", weight: "500", style: "normal" },
    { path: "../fonts/sora-600.woff2", weight: "600", style: "normal" },
    { path: "../fonts/sora-700.woff2", weight: "700", style: "normal" }
  ],
  variable: "--font-body",
  display: "swap"
});

const mono = localFont({
  src: [
    { path: "../fonts/ibm-plex-mono-500.woff2", weight: "500", style: "normal" },
    { path: "../fonts/ibm-plex-mono-600.woff2", weight: "600", style: "normal" }
  ],
  variable: "--font-mono",
  display: "swap"
});

export const metadata = {
  title: "ShillBuff",
  description: "Where raiders get buff. Live KOL raids, proved shills, points that can redeem when configured.",
  manifest: "/manifest.json",
  appleWebApp: { capable: true, title: "ShillBuff", statusBarStyle: "black-translucent" }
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
        <meta name="apple-mobile-web-app-title" content="ShillBuff" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"
        />
      </head>
      <body>
        <AppShell>{children}</AppShell>
        <PWAInit />
      </body>
    </html>
  );
}
