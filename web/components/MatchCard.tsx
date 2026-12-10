"use client";

import Link from "next/link";
import { useState } from "react";
import { deleteMatch, updateMatch } from "@/app/actions";
import { dayLabel, dd, mon } from "@/lib/format";
import ConfirmSubmit from "./ConfirmSubmit";
import { Chevron, Pencil, Trash } from "./Icons";
import { DateBlock, Pill } from "./ui";

type M = { id: number; match_date: string; opponent: string; venue: string; home_away: string; picked: number };

/** One match day: open it to pick the XI, edit its details (with a confirm popup), or delete it. */
export default function MatchCard({ m, tour, team, qs, past }: { m: M; tour: number; team: number; qs: string; past: boolean }) {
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
    if (!changes.length) {
      e.preventDefault();
      setNote("Nothing has changed.");
      return;
    }
    if (!window.confirm(`Save these changes to the match vs ${m.opponent}?\n\n${changes.join("\n")}`)) e.preventDefault();
  };

  return (
    <div className={`glass overflow-hidden ${past && !editing ? "opacity-80" : ""}`}>
      <div className="flex items-center gap-2 py-3 pl-3.5 pr-2">
        <DateBlock mon={mon(m.match_date)} day={dd(m.match_date)} muted={past} />
        <Link href={`/team/xi${qs}&m=${m.id}`} className="ml-1 min-w-0 flex-1">
          <div className="truncate text-[17px] font-semibold">vs {m.opponent}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <Pill kind="grey">{m.home_away}</Pill>
            <Pill kind={m.picked >= 11 ? "paid" : m.picked ? "part" : "due"}>{m.picked}/11 picked</Pill>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => { setEditing((x) => !x); setNote(""); }}
          aria-label={`Edit match day vs ${m.opponent}`}
          aria-expanded={editing}
          className={`flex h-10 w-10 items-center justify-center rounded-xl transition ${editing ? "bg-club/10 text-club" : "text-club-muted hover:bg-club/5"}`}
        >
          <Pencil className="h-[18px] w-[18px]" />
        </button>
        <form action={deleteMatch}>
          <input type="hidden" name="id" value={m.id} />
          <input type="hidden" name="t" value={tour} />
          <input type="hidden" name="team" value={team} />
          <ConfirmSubmit
            message={`Delete the match day vs ${m.opponent}? The picked XI is deleted too.`}
            label="Delete match day"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-club-muted transition hover:bg-club-red/10 hover:text-club-red"
          >
            <Trash className="h-[18px] w-[18px]" />
          </ConfirmSubmit>
        </form>
        <Link href={`/team/xi${qs}&m=${m.id}`} aria-label={`Pick XI vs ${m.opponent}`} className="flex h-10 w-6 items-center justify-center text-club-muted">
          <Chevron className="h-5 w-5" />
        </Link>
      </div>

      {editing && (
        <form action={updateMatch} onSubmit={confirmSave} onChange={() => setNote("")} className="animate-rise flex flex-col gap-3 border-t border-club/10 px-4 pb-4 pt-3">
          <input type="hidden" name="id" value={m.id} />
          <input type="hidden" name="t" value={tour} />
          <input type="hidden" name="team" value={team} />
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
          {note && <p className="text-[15px] text-club-muted">{note}</p>}
          <div className="grid grid-cols-2 gap-2.5">
            <button type="button" onClick={() => setEditing(false)} className="btn-ghost">Cancel</button>
            <button className="btn-primary">Save changes</button>
          </div>
        </form>
      )}
    </div>
  );
}
