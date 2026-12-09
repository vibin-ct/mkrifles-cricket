import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import Flash from "@/components/Flash";
import SwRegister from "@/components/SwRegister";
import "./globals.css";

// Every screen shows live club data, so build each page when it is opened, never at deploy time.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "MK Rifles CC",
  description: "Nets sessions, payments and team selection for MK Rifles Cricket Club.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "MK Rifles", statusBarStyle: "default" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#EEF4EF",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB">
      <body className="min-h-dvh font-sans antialiased">
        <div className="app-bg" aria-hidden="true" />
        {children}
        <Suspense>
          <Flash />
        </Suspense>
        <SwRegister />
      </body>
    </html>
  );
}
