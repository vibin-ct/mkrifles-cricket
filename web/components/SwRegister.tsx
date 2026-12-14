"use client";

import { useEffect } from "react";
import { reloadIfOutdated } from "@/lib/version";

export default function SwRegister() {
  useEffect(() => {
    // In development the worker caches nothing (file names don't change between edits) but still shows notifications.
    const dev = process.env.NODE_ENV !== "production";
    if ("serviceWorker" in navigator) navigator.serviceWorker.register(dev ? "/sw.js?dev" : "/sw.js").catch(() => {});
    if (dev) {
      if ("caches" in window) caches.keys().then((ks) => ks.forEach((k) => caches.delete(k))).catch(() => {});
      return;
    }
    // A home-screen app can stay open for days: when it comes back to the front, move to the latest version.
    const onShow = () => document.visibilityState === "visible" && reloadIfOutdated();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);
  return null;
}
