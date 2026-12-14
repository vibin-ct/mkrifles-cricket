"use client";

import Link from "next/link";
import { useState } from "react";
import { deleteMatch, updateMatch } from "@/app/actions";
import { dayLabel, dd, mon } from "@/lib/format";
import ConfirmSubmit from "./ConfirmSubmit";
import { Chevron, Pencil, Trash } from "./Icons";
import { DateBlock, Pill } from "./ui";

type M = { id: number; match_date: string; opponent: string; venue: string; home_away: string; picked: number };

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
    if (!changes.length) {
      e.preventDefault();
      setNote("Nothing has changed.");
      return;
    }
    if (!window.confirm(`Save these changes to the match vs ${m.opponent}?\n\n${changes.join("\n")}`)) e.preventDefault();
  };

  return (
    <section className="glass overflow-hidden">
      <div className="flex items-center gap-1 py-1.5 pl-4 pr-2">
        <div className="min-w-0 flex-1 truncate text-[13px] text-club-muted">
          {m.home_away}
          {m.venue ? ` · ${m.venue}` : ""}
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing((x) => !x);
            setNote("");
          }}
          aria-expanded={editing}
          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-[15px] font-semibold text-club transition ${editing ? "bg-club/10" : "hover:bg-club/5"}`}
        >
          <Pencil className="h-4 w-4" /> Edit
        </button>
        <form action={deleteMatch}>
          <input type="hidden" name="id" value={m.id} />
          <input type="hidden" name="t" value={tour} />
          <input type="hidden" name="team" value={team} />
          <ConfirmSubmit
            message={`Delete the match day vs ${m.opponent}? The picked XI is deleted too.`}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-[15px] font-semibold text-club-red transition hover:bg-club-red/10"
          >
            <Trash className="h-4 w-4" /> Delete
          </ConfirmSubmit>
        </form>
      </div>

      {editing && (
        <form action={updateMatch} onSubmit={confirmSave} onChange={() => setNote("")} className="animate-rise flex flex-col gap-3 border-t border-club/10 px-4 pb-4 pt-3">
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
