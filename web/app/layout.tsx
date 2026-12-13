import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import Flash from "@/components/Flash";
import Splash, { SPLASH_SCRIPT } from "@/components/Splash";
import SwRegister from "@/components/SwRegister";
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

const STATUS_BAR_SCRIPT = `try{var n="apple-mobile-web-app-status-bar-style",m=document.querySelector("meta[name="+n+"]");if(!m){m=document.createElement("meta");m.name=n;document.head.appendChild(m)}m.content=matchMedia("(prefers-color-scheme: dark)").matches?"black-translucent":"default"}catch(e){}`;

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#D6E0D9" },
    { media: "(prefers-color-scheme: dark)", color: "#1D5C55" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: the launch-screen script may add a class to <html> before React loads.
    <html lang="en-GB" suppressHydrationWarning>
      <head>
        {/* Older iOS versions still look for this tag to open the home-screen icon as an app. */}
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="MK Rifles" />
        {/* Status bar: in dark mode the app draws underneath it (white clock on the teal glow, no band);
            in light mode iOS keeps its normal bar with dark text. Read once when the app opens. */}
        <script dangerouslySetInnerHTML={{ __html: STATUS_BAR_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: SPLASH_SCRIPT }} />
      </head>
      <body className="min-h-dvh font-sans antialiased">
        <div className="app-bg" aria-hidden="true" />
        <Splash />
        {children}
        <Suspense>
          <Flash />
        </Suspense>
        <SwRegister />
      </body>
    </html>
  );
}
