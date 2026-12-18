"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { flushViews, reportProblem, reportView } from "@/lib/report";

/** Notes each screen a member opens, and faults no other code caught. See app/api/activity. */
export default function Track() {
  const path = usePathname();
  const last = useRef(0);
  useEffect(() => {
    const seen = () => {
      last.current = Date.now();
      reportView(path);
    };
    seen();
    // Back to an app left open: that counts as using it again.
    const onShow = () => {
      if (document.visibilityState === "hidden") flushViews(); // leaving the app: send what is waiting
      else if (Date.now() - last.current > 120_000) seen();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [path]);

  useEffect(() => {
    // Only the app's own files: browser extensions cause errors too.
    const ours = (e: unknown) => String((e as Error)?.stack ?? "").includes("/_next/");
    const onError = (e: ErrorEvent) => ours(e.error) && reportProblem("screen", e.error);
    const onReject = (e: PromiseRejectionEvent) => ours(e.reason) && reportProblem("screen", e.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onReject);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onReject);
    };
  }, []);
  return null;
}
