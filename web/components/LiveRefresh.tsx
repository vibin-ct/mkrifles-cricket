"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const EVERY = 30_000;
const STOP = 15 * 60_000;

/** Fetches the page again every 30 seconds while it is on screen; rests after 15 minutes without a touch. */
export default function LiveRefresh() {
  const router = useRouter();
  const touched = useRef(0);
  const [live, setLive] = useState(true);
  useEffect(() => {
    touched.current = Date.now();
    const onTouch = () => {
      touched.current = Date.now();
      setLive(true);
    };
    const t = setInterval(() => {
      if (document.hidden) return;
      const on = Date.now() - touched.current < STOP;
      setLive(on);
      if (on) router.refresh();
    }, EVERY);
    window.addEventListener("pointerdown", onTouch);
    return () => {
      clearInterval(t);
      window.removeEventListener("pointerdown", onTouch);
    };
  }, [router]);
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-club-muted">
      <span aria-hidden className={`h-2 w-2 rounded-full ${live ? "bg-club" : "bg-club-soft"}`} />
      {live ? "Live" : "Paused, tap to resume"}
    </span>
  );
}
