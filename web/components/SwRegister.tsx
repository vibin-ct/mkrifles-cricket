"use client";

import { useEffect } from "react";
import { reloadIfOutdated } from "@/lib/version";

export default function SwRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") {
      // Development: file names don't change between edits, so a worker left over from a production run
      // would keep serving old code. Remove it and its cache.
      navigator.serviceWorker?.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
      if ("caches" in window) caches.keys().then((ks) => ks.forEach((k) => caches.delete(k))).catch(() => {});
      return;
    }
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    // A home-screen app can stay open for days: when it comes back to the front, move to the latest version.
    const onShow = () => document.visibilityState === "visible" && reloadIfOutdated();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);
  return null;
}
