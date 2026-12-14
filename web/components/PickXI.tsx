"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { saveXI } from "@/app/actions";
import { shortDate } from "@/lib/format";
import { Ball, Bat, Check, RoleIcons } from "./Icons";
import { saveFailed } from "@/lib/version";
import { toast } from "./Flash";

export type XIRow = { id: number; name: string; role: string; played: number; last: string | null; nets: number | null };

const XI = 11;
const FILTERS = [
  { k: "all", label: "All" },
  { k: "bat", label: "Bat" },
  { k: "ball", label: "Bowl" },
  { k: "both", label: "AR" },
] as const;
type F = (typeof FILTERS)[number]["k"];

/** Nets attendance colour, same bands as the Nets › Insights chart. */
const netsTone = (p: number) => (p < 30 ? "text-[#F43F5E]" : p < 60 ? "text-[#F59E0B]" : "text-club");

export default function PickXI({ mid, rows, chosen, focus }: { mid: number; rows: XIRow[]; chosen: number[]; focus?: number }) {
  // A player sent here from "Due a game" is ticked straight away if there's room (still needs Save).
  const [sel, setSel] = useState(() => {
    const s = new Set(chosen);
    if (focus && !s.has(focus) && s.size < XI && rows.some((r) => r.id === focus)) s.add(focus);
    return s;
  });
  const [filter, setFilter] = useState<F>("all");
  const [pending, start] = useTransition();
  const focusRef = useRef<HTMLButtonElement>(null);
  const dirty = useMemo(() => sel.size !== chosen.length || chosen.some((c) => !sel.has(c)), [sel, chosen]);
  const n = sel.size;
  const full = n >= XI;

  useEffect(() => {
    if (focus) focusRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [focus]);

  const roleOf = (r: XIRow) => (r.role === "bat" || r.role === "ball" || r.role === "both" ? r.role : "");
  const picked = rows.filter((r) => sel.has(r.id));
  const count = (k: string) => picked.filter((r) => roleOf(r) === k).length;
  const unset = picked.filter((r) => !roleOf(r)).length;
  const inFilter = (k: F) => (k === "all" ? rows : rows.filter((r) => roleOf(r) === k));
  const shown = inFilter(filter);

  const toggle = (id: number) => {
    if (!sel.has(id) && full) {
      toast("The XI is full. Untick a player first.", true);
      return;
    }
    setSel((s) => {
      const x = new Set(s);
      if (x.has(id)) x.delete(id);
      else x.add(id);
      return x;
    });
  };

  const save = () =>
    start(async () => {
      try {
        const r = await saveXI(mid, [...sel]);
        if (!r.ok) return toast(r.error ?? "Couldn't save. Reload and try again.", true);
        toast(`Saved · ${n} picked${r.notified ? ` · told ${r.notified} phone${r.notified === 1 ? "" : "s"}` : ""}`); // the save already sends back the updated page
      } catch (e) {
        toast(await saveFailed(e), true);
      }
    });

  return (
    <>
      <div className="glass sticky top-2 z-30 !bg-[rgba(255,255,255,0.97)] px-4 py-3 backdrop-blur-xl dark:!bg-[rgba(17,34,28,0.95)]">
        <div className="flex items-center gap-3">
          <div className="flex-1">
            <div className={`text-[22px] font-bold tabular-nums ${n === XI ? "text-club" : n > XI ? "text-club-red" : ""}`}>
              {n}/{XI}
            </div>
            <div className="text-[13px] text-club-muted">{n > XI ? `${n - XI} too many` : n === XI ? "Full XI" : `${XI - n} to pick`}</div>
          </div>
          <button className="btn-primary" disabled={pending || !dirty} onClick={save}>
            {pending ? "Saving…" : "Save XI"}
          </button>
        </div>
        {/* Live squad balance */}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-club/10 pt-2 text-[13px] font-semibold tabular-nums" aria-label="Squad balance">
          <span className="inline-flex items-center gap-1">
            <Bat className="h-4 w-4" /> {count("bat")} Bat
          </span>
          <span className="text-club-muted">·</span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-flex">
              <Bat className="h-4 w-4" />
              <Ball className="h-4 w-4" />
            </span>{" "}
            {count("both")} AR
          </span>
          <span className="text-club-muted">·</span>
          <span className="inline-flex items-center gap-1">
            <Ball className="h-4 w-4" /> {count("ball")} Bowl
          </span>
          {unset > 0 && <span className="font-medium text-club-muted">· {unset} role not set</span>}
        </div>
      </div>

      <div className="-mb-1 flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden px-0.5" role="group" aria-label="Filter by role">
        {FILTERS.map((f) => {
          const on = filter === f.k;
          return (
            <button
              key={f.k}
              type="button"
              onClick={() => setFilter(f.k)}
              aria-pressed={on}
              className={`h-8 shrink-0 rounded-full px-3.5 text-[14px] font-semibold transition ${
                on ? "bg-cta text-oncta" : "bg-club/[.08] text-club-ink2 dark:bg-[rgba(255,255,255,0.08)]"
              }`}
            >
              {f.label} <span className={`tabular-nums ${on ? "opacity-80" : "text-club-muted"}`}>{inFilter(f.k).length}</span>
            </button>
          );
        })}
      </div>
      <p className="-mt-1 px-1 text-[13px] text-club-muted">Sorted by fewest games played, so everyone gets a fair go. Nets = net attendance this year.</p>

      <section className="glass overflow-hidden">
        {shown.length === 0 && <p className="px-4 py-5 text-center text-[15px] text-club-muted">No players with this role.</p>}
        {shown.map((r) => {
          const on = sel.has(r.id);
          const isFocus = r.id === focus;
          return (
            <button
              key={r.id}
              ref={isFocus ? focusRef : undefined}
              type="button"
              onClick={() => toggle(r.id)}
              aria-pressed={on}
              className={`flex min-h-[58px] w-full items-center gap-3 border-t border-club/10 px-4 text-left transition first:border-t-0 ${
                on ? "bg-club/[.08]" : full ? "opacity-45" : "hover:bg-white/40"
              } ${isFocus ? "animate-flash ring-2 ring-inset ring-club" : ""}`}
            >
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-all duration-150 ${on ? "bg-club" : "border-2 border-club/35"}`}>
                {on && <Check className="h-4 w-4 text-onclub" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 truncate text-[17px] font-semibold">
                  {r.name} <RoleIcons role={r.role} className="text-club-muted" />
                </span>
                <span className="block text-[13px] text-club-muted">{r.last ? `Last played ${shortDate(r.last)}` : "Not played yet"}</span>
              </span>
              <span className="w-12 text-right">
                <span className={`block text-[15px] font-bold tabular-nums ${r.nets == null ? "text-club-muted" : netsTone(r.nets)}`}>{r.nets == null ? "–" : `${r.nets}%`}</span>
                <span className="block text-[11px] text-club-muted">nets</span>
              </span>
              <span className="w-11 text-right">
                <span className="block text-lg font-bold tabular-nums">{r.played}</span>
                <span className="block text-[11px] text-club-muted">played</span>
              </span>
            </button>
          );
        })}
      </section>
    </>
  );
}
