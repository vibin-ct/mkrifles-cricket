"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { deleteMatch, updateMatch } from "@/app/actions";
import { dayLabel, dd, mon } from "@/lib/format";
import ConfirmSubmit from "./ConfirmSubmit";
import { Chevron, More, Pencil, Trash } from "./Icons";
import { DateBlock, Pill } from "./ui";

type M = { id: number; match_date: string; opponent: string; venue: string; home_away: string; picked: number; fee?: number };

/** One match day in the list: the whole card opens it (Pick XI). Edit and Delete live inside the match screen. */
export default function MatchCard({ m, qs, past }: { m: M; qs: string; past: boolean }) {
  return (
    <Link href={`/team/xi${qs}&m=${m.id}`} className={`glass flex items-center gap-2 py-3 pl-3.5 pr-3 transition active:scale-[.99] ${past ? "opacity-80" : ""}`}>
      <DateBlock mon={mon(m.match_date)} day={dd(m.match_date)} muted={past} />
      <div className="ml-1 min-w-0 flex-1">
        <div className="text-[17px] font-semibold leading-snug">vs {m.opponent}</div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <Pill kind="grey">{m.home_away}</Pill>
          <Pill kind={m.picked >= 11 ? "paid" : m.picked ? "part" : "teal"}>{`${m.picked}/11 picked`}</Pill>
        </div>
      </div>
      <Chevron className="h-5 w-5 shrink-0 text-club-muted" />
    </Link>
  );
}

/** Match details with Edit (confirm popup listing the changes) and Delete, shown on the match's Pick XI screen. */
export function MatchActions({ m, tour, team, back }: { m: M; tour: number; team: number; back: string }) {
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState("");

  // Before saving, list exactly what will change and ask to confirm.
  const confirmSave = (e: React.FormEvent<HTMLFormElement>) => {
    const f = new FormData(e.currentTarget);
    const v = (k: string) => String(f.get(k) ?? "").trim();
    const changes: string[] = [];
    if (v("match_date") !== m.match_date) changes.push(`Date: ${dayLabel(m.match_date)} → ${v("match_date") ? dayLabel(v("match_date")) : "(none)"}`);
    if (v("opponent") !== m.opponent) changes.push(`Opponent: ${m.opponent} → ${v("opponent") || "(none)"}`);
    if (v("home_away") !== m.home_away) changes.push(`Home / Away: ${m.home_away} → ${v("home_away")}`);
    if (v("venue") !== m.venue) changes.push(`Venue: ${m.venue || "(none)"} → ${v("venue") || "(none)"}`);
    if (Number(v("fee") || 0) !== Number(m.fee ?? 0)) changes.push(`Match fee: £${Number(m.fee ?? 0).toFixed(2)} → £${Number(v("fee") || 0).toFixed(2)}`);
    if (!changes.length) {
      e.preventDefault();
      setNote("Nothing has changed.");
      return;
    }
    if (!window.confirm(`Save these changes to the match vs ${m.opponent}?\n\n${changes.join("\n")}`)) e.preventDefault();
  };

  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  // Close the menu on any tap outside it, or Escape.
  useEffect(() => {
    if (!menu) return;
    const off = (e: Event) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("pointerdown", off);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", off);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);

  const item = "flex w-full items-center gap-2.5 px-4 py-3 text-left text-[15px] font-medium transition hover:bg-club/5 active:bg-club/10";

  return (
    <section className={`glass ${menu ? "relative z-40" : ""}`}>
      <div className="flex items-center gap-2 py-2 pl-4 pr-2">
        <div className="min-w-0 flex-1">
          <div className="text-[12px] font-semibold uppercase tracking-wide text-club-muted">Match details</div>
          <div className="truncate text-[15px]">
            {m.home_away}
            {m.venue ? ` · ${m.venue}` : ""}
          </div>
        </div>
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenu((x) => !x)}
            aria-haspopup="menu"
            aria-expanded={menu}
            aria-label="Match options"
            className={`flex h-10 w-10 items-center justify-center rounded-full text-club-ink2 transition ${menu ? "bg-club/10" : "hover:bg-club/5"}`}
          >
            <More className="h-5 w-5" />
          </button>
          {menu && (
            <div
              role="menu"
              className="animate-rise absolute right-0 top-11 z-50 w-56 overflow-hidden rounded-2xl border border-[rgba(17,66,50,0.08)] bg-white shadow-[0_12px_32px_rgba(0,0,0,0.18)] dark:border-[rgba(255,255,255,0.08)] dark:bg-[#17291F]"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(false);
                  setEditing(true);
                  setNote("");
                }}
                className={item}
              >
                <Pencil className="h-[18px] w-[18px] text-club-muted" /> Edit match details
              </button>
              <form action={deleteMatch} className="border-t border-club/10 dark:border-[rgba(255,255,255,0.06)]">
                <input type="hidden" name="id" value={m.id} />
                <input type="hidden" name="t" value={tour} />
                <input type="hidden" name="team" value={team} />
                <ConfirmSubmit message={`Delete the match day vs ${m.opponent}? The picked XI is deleted too.`} className={`${item} text-club-red`}>
                  <Trash className="h-[18px] w-[18px]" /> Delete match day
                </ConfirmSubmit>
              </form>
            </div>
          )}
        </div>
      </div>

      {editing && (
        <form action={updateMatch} onSubmit={confirmSave} onChange={() => setNote("")} className="animate-rise flex flex-col gap-3 border-t border-club/10 px-4 pb-4 pt-3 dark:border-[rgba(255,255,255,0.06)]">
          <div className="text-[15px] font-semibold">Edit match details</div>
          <input type="hidden" name="id" value={m.id} />
          <input type="hidden" name="t" value={tour} />
          <input type="hidden" name="team" value={team} />
          <input type="hidden" name="back" value={back} />
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="label" htmlFor={`md-${m.id}`}>Date</label>
              <input id={`md-${m.id}`} name="match_date" type="date" required defaultValue={m.match_date} className="field" />
            </div>
            <div>
              <label className="label" htmlFor={`ha-${m.id}`}>Home / Away</label>
              <select id={`ha-${m.id}`} name="home_away" defaultValue={m.home_away} className="field">
                <option>Home</option>
                <option>Away</option>
              </select>
            </div>
          </div>
          <div>
            <label className="label" htmlFor={`op-${m.id}`}>Opponent</label>
            <input id={`op-${m.id}`} name="opponent" required defaultValue={m.opponent} className="field" />
          </div>
          <div>
            <label className="label" htmlFor={`ve-${m.id}`}>Venue (optional)</label>
            <input id={`ve-${m.id}`} name="venue" defaultValue={m.venue} className="field" />
          </div>
          <div>
            <label className="label" htmlFor={`fe-${m.id}`}>Match fee per player (£)</label>
            <input id={`fe-${m.id}`} name="fee" inputMode="decimal" defaultValue={m.fee ? Number(m.fee).toFixed(2) : ""} placeholder="0.00" className="field" />
          </div>
          {note && <p className="text-[15px] text-club-muted">{note}</p>}
          <div className="grid grid-cols-2 gap-2.5">
            <button type="button" onClick={() => setEditing(false)} className="btn-ghost">
              Cancel
            </button>
            <button className="btn-primary">Save changes</button>
          </div>
        </form>
      )}
    </section>
  );
}
