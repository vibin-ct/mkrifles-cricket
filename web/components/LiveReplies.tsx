"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { LiveReply } from "@/lib/me";

const Live = createContext<LiveReply[]>([]);

const FAST = 6_000; // while the player is likely watching
const SLOW = 30_000; // left open without a touch
const WATCHING = 2 * 60_000;

/**
 * Keeps the replies on My Club current. One small request covers every card; nothing is asked while the app is in
 * the background, and it slows down when the screen is just left open. Coming back to the app updates it at once.
 */
export default function LiveReplies({ start, children }: { start: LiveReply[]; children: React.ReactNode }) {
  const router = useRouter();
  const [data, setData] = useState(start);
  const refreshed = useRef("");
  const key = JSON.stringify(start);

  useEffect(() => {
    const first = JSON.parse(key) as LiveReply[];
    setData(first); // the server just sent a newer page (e.g. after my own reply)
    const ids = first.map((s) => s.id).join();
    const ctl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let touched = Date.now();
    let busy = false;
    let fails = 0;

    const next = () => {
      clearTimeout(timer);
      if (ctl.signal.aborted || document.hidden) return;
      const wait = fails || Date.now() - touched > WATCHING ? SLOW : FAST;
      timer = setTimeout(check, wait + Math.random() * 1000); // spread out, so phones don't all ask together
    };
    const check = async () => {
      if (busy || ctl.signal.aborted || document.hidden) return;
      busy = true;
      try {
        const r = await fetch("/api/club/replies", { signal: ctl.signal, cache: "no-store" });
        if (r.status === 401) return ctl.abort(); // signed out elsewhere: stop asking
        if (!r.ok) throw new Error(String(r.status));
        const now = (await r.json()) as LiveReply[];
        if (ctl.signal.aborted) return;
        fails = 0;
        setData(now);
        // A session was added or removed: fetch the page again, once per change.
        const nowIds = now.map((s) => s.id).join();
        if (nowIds !== ids && refreshed.current !== nowIds) {
          refreshed.current = nowIds;
          router.refresh();
        }
      } catch {
        fails++; // no signal: keep showing the last names and try again later
      } finally {
        busy = false;
        next();
      }
    };
    const onShow = () => {
      clearTimeout(timer);
      if (document.hidden) return;
      touched = Date.now();
      check();
    };
    const onTouch = () => {
      const slow = Date.now() - touched > WATCHING;
      touched = Date.now();
      if (slow) check();
    };
    next();
    document.addEventListener("visibilitychange", onShow);
    addEventListener("pointerdown", onTouch, { passive: true });
    return () => {
      ctl.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
      removeEventListener("pointerdown", onTouch);
    };
  }, [key, router]);

  return <Live.Provider value={data}>{children}</Live.Provider>;
}

const useSession = (id: number) => useContext(Live).find((s) => s.id === id);

/** "5 available · 2 not", kept current. */
export function ReplyCount({ id }: { id: number }) {
  const s = useSession(id);
  return (
    <div className="text-[14px] font-medium tabular-nums text-club-muted">
      {s?.available ?? 0} available · {s?.notAvailable ?? 0} not
    </div>
  );
}

const SHOWN = 6; // me and five others; the rest with one tap
const initials = (name: string) => {
  const w = name.split(/\s+/).filter((x) => /^\p{L}/u.test(x));
  return ((w[0]?.[0] ?? "?") + (w.length > 1 ? w[w.length - 1][0] : "")).toUpperCase();
};

/** Who's coming: a chip per player, me first. A new name slides in as soon as that player taps Available. */
export function WhoIsIn({ id, me }: { id: number; me: string }) {
  const others = useSession(id)?.others ?? [];
  const [all, setAll] = useState(false);
  const names = all ? others : others.slice(0, SHOWN - 1);
  const more = others.length - names.length;
  return (
    <div className="border-t border-club/15 pt-3">
      <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-club-muted">
        <span className="relative flex h-2 w-2" aria-hidden>
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-club opacity-60 motion-reduce:animate-none" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-club" />
        </span>
        Who&apos;s coming
        <span className="ml-auto">
          <ReplyCount id={id} />
        </span>
      </div>
      <ul className="flex flex-wrap gap-1.5">
        <Chip name="You" mark={initials(me)} mine />
        {names.map((n, i) => (
          // Two players can share a name (different teams), so count repeats in the key.
          <Chip key={`${n}|${names.slice(0, i).filter((x) => x === n).length}`} name={n} mark={initials(n)} />
        ))}
        {(more > 0 || all) && others.length >= SHOWN && (
          <li>
            <button type="button" onClick={() => setAll(!all)} className="h-8 rounded-full px-3 text-[14px] font-semibold text-club">
              {all ? "Show less" : `+${more} more`}
            </button>
          </li>
        )}
      </ul>
      {others.length === 0 && <p className="mt-2 text-[13px] text-club-muted">You&apos;re the first. Others show here as they reply.</p>}
    </div>
  );
}

function Chip({ name, mark, mine = false }: { name: string; mark: string; mine?: boolean }) {
  return (
    <li className={`animate-rise flex h-8 max-w-full items-center gap-1.5 rounded-full pl-1 pr-3 text-[14px] font-medium ${mine ? "bg-club/20" : "bg-[rgba(118,118,128,0.12)] dark:bg-[rgba(255,255,255,0.08)]"}`}>
      <span aria-hidden className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${mine ? "bg-club text-onclub" : "bg-club/15 text-club"}`}>
        {mark}
      </span>
      <span className="truncate">{name}</span>
    </li>
  );
}
