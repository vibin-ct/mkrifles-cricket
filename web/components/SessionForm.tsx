"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveSession } from "@/app/actions";
import { Check } from "./Icons";
import { RoleIcons } from "./Icons";
import { saveFailed } from "@/lib/version";
import { toast } from "./Flash";

type P = { id: number; name: string; role: string; active: boolean };

export default function SessionForm({
  teamId,
  players,
  initial,
}: {
  teamId: number;
  players: P[];
  initial: { id?: number; session_date: string; venue: string; fee: number; notes: string; start_time: string; end_time: string; players: number[] };
}) {
  const router = useRouter();
  const [date, setDate] = useState(initial.session_date);
  const [from, setFrom] = useState(initial.start_time);
  const [to, setTo] = useState(initial.end_time);
  // To follows From (one hour later) until the manager sets To themselves, or when it was already set.
  const autoTo = useRef(!initial.end_time);
  const [venue, setVenue] = useState(initial.venue);
  const [fee, setFee] = useState(initial.fee ? initial.fee.toFixed(2) : "");
  const [notes, setNotes] = useState(initial.notes);
  const [sel, setSel] = useState<Set<number>>(new Set(initial.players));
  const [find, setFind] = useState("");
  const [notify, setNotify] = useState(true);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();

  const shown = useMemo(() => players.filter((p) => p.name.toLowerCase().includes(find.toLowerCase())), [players, find]);
  const toggle = (id: number) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const submit = () => {
    setErr("");
    if (!from || !to) {
      setErr("Add the From and To times.");
      toast("Add the From and To times.", true);
      return;
    }
    start(async () => {
      let r: Awaited<ReturnType<typeof saveSession>>;
      try {
        r = await saveSession({
          id: initial.id,
          team_id: teamId,
          session_date: date,
          venue,
          fee: Number(fee) || 0,
          notes,
          start_time: from,
          end_time: to,
          players: [...sel],
          notify: !initial.id && notify,
        });
      } catch (e) {
        const m = await saveFailed(e);
        setErr(m);
        toast(m, true);
        return;
      }
      if (!r.ok) {
        setErr(r.error ?? "Couldn't save.");
        toast(r.error ?? "Couldn't save.", true);
        return;
      }
      const done = initial.id
        ? r.moved && r.notified
          ? `Session saved · change sent to ${r.notified} ${r.notified === 1 ? "phone" : "phones"}`
          : "Session saved"
        : r.notified ? `Session created · sent to ${r.notified} ${r.notified === 1 ? "phone" : "phones"}` : "Session created";
      router.push(`/nets?team=${teamId}&msg=${encodeURIComponent(done)}`);
    });
  };

  return (
    <>
      <section className="glass grid grid-cols-2 gap-x-3 gap-y-3.5 p-4">
        <div className="col-span-2 sm:col-span-1">
          <label className="label" htmlFor="d">Date</label>
          <input id="d" type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="col-span-2 sm:col-span-1">
          <label className="label" htmlFor="f">Fee per player</label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-[12px] text-[17px] text-club-muted">£</span>
            <input id="f" inputMode="decimal" className="field pl-7 font-semibold" placeholder="0.00" value={fee} onChange={(e) => setFee(e.target.value.replace(/[^0-9.]/g, ""))} />
          </div>
        </div>
        <TimePick
          id="t1"
          label="From"
          value={from}
          onChange={(v) => {
            setFrom(v);
            if (v && autoTo.current) setTo(`${String((Number(v.slice(0, 2)) + 1) % 24).padStart(2, "0")}${v.slice(2)}`);
          }}
        />
        <TimePick
          id="t2"
          label="To"
          value={to}
          onChange={(v) => {
            autoTo.current = false;
            setTo(v);
          }}
        />
        {initial.id && (
          <p className="col-span-2 -mt-1.5 px-0.5 text-[13px] text-club-muted">Changing the date or time sends players a notification.</p>
        )}
        <div className="col-span-2">
          <label className="label" htmlFor="v">Venue</label>
          <input id="v" className="field" placeholder="e.g. Indoor nets · Lane 2" value={venue} onChange={(e) => setVenue(e.target.value)} />
        </div>
        <div className="col-span-2">
          <label className="label" htmlFor="n">Notes (optional)</label>
          <input id="n" className="field" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <p className="col-span-2 -mt-1 px-0.5 text-[13px] leading-relaxed text-club-muted">
          The fee is the default amount on the Attendance screen. You can still change it for one player there.
        </p>
      </section>

      <section className="glass overflow-hidden">
        <div className="flex flex-col gap-3 px-4 pb-3 pt-4">
          <div className="flex items-center justify-between">
            <h2 className="h2">Players</h2>
            <span className="text-[15px] font-semibold text-club">{sel.size} selected</span>
          </div>
          <input className="field" type="search" placeholder="Search players" aria-label="Search players" value={find} onChange={(e) => setFind(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-ghost min-h-[36px] rounded-full px-3 text-[13px]" onClick={() => setSel(new Set(players.filter((p) => p.active).map((p) => p.id)))}>
              Select all active
            </button>
            <button type="button" className="btn-ghost min-h-[36px] rounded-full px-3 text-[13px]" onClick={() => setSel(new Set())}>
              Clear
            </button>
          </div>
        </div>
        {shown.map((p) => {
          const on = sel.has(p.id);
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => toggle(p.id)}
              aria-pressed={on}
              className="flex min-h-[52px] w-full items-center gap-3 border-t border-club/10 px-4 text-left text-[17px] font-medium transition-colors active:bg-white/60"
            >
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition duration-150 ${on ? "scale-100 bg-club" : "border-2 border-club/35"}`}>
                {on && <Check className="h-4 w-4 text-onclub" />}
              </span>
              <span className="flex-1">{p.name}{!p.active && <span className="ml-1 text-[13px] text-club-muted">(retired)</span>}</span>
              <RoleIcons role={p.role} />
            </button>
          );
        })}
        {players.length === 0 && <p className="border-t border-club/10 px-4 py-4 text-[15px] text-club-muted">No players in this team yet. Add them in Admin › Players.</p>}
      </section>

      {!initial.id && (
        <label className="glass flex items-center gap-3 p-4">
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="h-5 w-5 accent-[#14B8A6]" />
          <span className="flex-1">
            <span className="block text-[16px] font-semibold">Notify all players</span>
            <span className="block text-[13px] text-club-muted">Sends a notification to everyone who turned notifications on</span>
          </span>
        </label>
      )}
      {err && <p className="px-1 text-[15px] font-semibold text-club-red" role="alert">{err}</p>}
      <button className="btn-primary h-[52px] text-base" disabled={pending} onClick={submit}>
        {pending ? "Saving…" : `${initial.id ? "Save session" : "Create session"} · ${sel.size} players`}
      </button>
    </>
  );
}

const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0"));
const MINUTES = ["00", "15", "30", "45"];

/** Hour and minutes as two lists (phones show them as wheels). Minutes start at 00 and can be changed. */
function TimePick({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  const [h, m] = value ? value.split(":") : ["", ""];
  const mins = MINUTES.includes(m) ? MINUTES : [...MINUTES, m].filter(Boolean).sort();
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <div className="flex items-center gap-1.5">
        <select id={id} required aria-label={`${label} hour`} className="field flex-1 px-2.5 tabular-nums" value={h} onChange={(e) => onChange(e.target.value ? `${e.target.value}:${m || "00"}` : "")}>
          <option value="">--</option>
          {HOURS.map((x) => (
            <option key={x} value={x}>{x}</option>
          ))}
        </select>
        <span className="font-bold text-club-muted">:</span>
        <select aria-label={`${label} minutes`} className="field flex-1 px-2.5 tabular-nums" value={m || "00"} disabled={!h} onChange={(e) => onChange(`${h}:${e.target.value}`)}>
          {mins.map((x) => (
            <option key={x} value={x}>{x}</option>
          ))}
        </select>
      </div>
    </div>
  );
}
