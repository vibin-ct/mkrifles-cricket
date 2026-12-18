import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import Flash from "@/components/Flash";
import Splash, { SPLASH_SCRIPT } from "@/components/Splash";
import SwRegister from "@/components/SwRegister";
import Track from "@/components/Track";
import "./globals.css";

// Every screen shows live club data, so build each page when it is opened, never at deploy time.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "MK Rifles CC",
  description: "Nets sessions, payments and team selection for MK Rifles Cricket Club.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F6F8F7" },
    { media: "(prefers-color-scheme: dark)", color: "#1D5C55" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined; // see middleware.ts
  return (
    // suppressHydrationWarning: the launch-screen script may add a class to <html> before React loads.
    <html lang="en-GB" suppressHydrationWarning>
      <head>
        {/* Older iOS versions still look for this tag to open the home-screen icon as an app. */}
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="MK Rifles" />
        {/* Solid status bar. iOS 26.1+ puts a dark band over "black-translucent" bars, so the page starts
            below the bar, and the bar is coloured (theme-color) to match the top of the page in each mode. */}
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: SPLASH_SCRIPT }} />
      </head>
      <body className="min-h-dvh font-sans antialiased">
        <div className="app-bg" aria-hidden="true" />
        <Splash />
        {children}
        <Suspense>
          <Flash />
        </Suspense>
        <SwRegister />
        <Track />
      </body>
    </html>
  );
}
