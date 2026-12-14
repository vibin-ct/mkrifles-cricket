"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addSessionPlayers, saveAttendance } from "@/app/actions";
import { money } from "@/lib/format";
import { ABSENT, ABSENT_PAID, calc, owes, PAID, PART, PENDING, STATUS_ORDER, UPCOMING, NO_FEE } from "@/lib/rules";
import { Check, Cloud, Download, DoubleCheck, Plus } from "./Icons";
import { saveFailed } from "@/lib/version";
import { toast } from "./Flash";
import { Metric, Pill } from "./ui";

export type EditRow = { id: number; name: string; attended: boolean; paid: boolean; amount: number; paid_date: string | null; reply?: string | null; attended_by?: string | null; paid_by?: string | null };
type R = { id: number; name: string; attended: boolean; paid: boolean; amount: string; paid_date: string | null; reply?: string | null; attended_by?: string | null; paid_by?: string | null };

const PILL: Record<string, string> = { [PENDING]: "due", [PART]: "part", [PAID]: "paid", [NO_FEE]: "grey", [ABSENT]: "grey", [ABSENT_PAID]: "blue", [UPCOMING]: "blue" };

export default function AttendanceEditor({
  sid,
  fee,
  date,
  rows: initial,
  others = [],
  locked,
  driveReady,
  returnTo,
}: {
  sid: number;
  fee: number;
  date: string;
  rows: EditRow[];
  others?: { id: number; name: string; team: string }[];
  locked: boolean;
  driveReady: boolean;
  returnTo: string;
}) {
  const router = useRouter();
  const start0 = () => initial.map((r) => ({ ...r, amount: r.amount > 0 ? r.amount.toFixed(2) : "" }));
  const [rows, setRows] = useState<R[]>(start0);
  // What's saved in the database, to tell whether there are unsaved changes.
  const [base, setBase] = useState<R[]>(start0);
  // "Add a player who came": club players (any team) not in this session.
  const [pool, setPool] = useState(others);
  const [addOpen, setAddOpen] = useState(false);
  const [pick, setPick] = useState<Set<number>>(new Set());
  const [find, setFind] = useState("");
  const [adding, startAdd] = useTransition();
  const [hint, setHint] = useState("");
  const [pending, start] = useTransition();
  const [drive, setDrive] = useState<"idle" | "busy">("idle");
  const timers = useRef<number[]>([]);

  const set = (i: number, patch: Partial<R>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const calcRows = useMemo(
    () =>
      rows.map((r) =>
        calc({
          id: r.id, session_id: sid, team_id: 0, team: "", session_date: date, venue: "", fee, player_id: r.id, player: r.name,
          attended: r.attended, paid: r.paid, paid_date: r.paid_date,
          amount_paid: r.paid && !(Number(r.amount) > 0) ? fee : Number(r.amount) || 0,
        }),
      ),
    [rows, fee, sid, date],
  );
  const dirty = useMemo(() => JSON.stringify(rows) !== JSON.stringify(base), [rows, base]);

  const byName = (a: R, b: R) => a.name.localeCompare(b.name);
  const addCount = pick.size;
  // Type-ahead: names starting with what's typed come first, then names containing it. Up to 6.
  const term = find.trim().toLowerCase();
  const matches = term
    ? pool
        .filter((p) => !pick.has(p.id) && p.name.toLowerCase().includes(term))
        .sort((a, b) => {
          const sa = a.name.toLowerCase().split(" ").some((w) => w.startsWith(term)) ? 0 : 1;
          const sb = b.name.toLowerCase().split(" ").some((w) => w.startsWith(term)) ? 0 : 1;
          return sa - sb || a.name.localeCompare(b.name);
        })
        .slice(0, 6)
    : [];
  const picked = pool.filter((p) => pick.has(p.id));
  const searchRef = useRef<HTMLInputElement>(null);
  const choose = (id: number) => {
    setPick((s) => new Set(s).add(id));
    setFind("");
    searchRef.current?.focus();
  };
  const addPlayers = () =>
    startAdd(async () => {
      try {
        const r = await addSessionPlayers(sid, [...pick]);
        if (!r.ok || !r.rows) {
          toast(r.error ?? "Couldn't add.", true);
          return;
        }
        // Added players are already saved (ticked as came), so they go into the saved baseline too;
        // any unsaved ticks on the other rows are kept.
        const fresh: R[] = r.rows.map((x) => ({ id: x.id, name: x.name, attended: true, paid: false, amount: "", paid_date: null }));
        setRows((rs) => [...rs, ...fresh].sort(byName));
        setBase((bs) => [...bs, ...fresh].sort(byName));
        const got = new Set(r.rows.map((x) => x.player_id));
        setPool((ps) => ps.filter((p) => !got.has(p.id)));
        setPick(new Set());
        setFind("");
        setAddOpen(false);
        const names = fresh.map((x) => x.name).join(", ");
        toast(`Added ${names}. Tick Paid when they pay, then Save.`);
      } catch (e) {
        toast(await saveFailed(e), true);
      }
    });

  // Often everyone picked for the session turns up: tick (or untick) Came for the whole list at once.
  const allCame = rows.length > 0 && rows.every((r) => r.attended);
  const toggleCame = () => {
    timers.current.forEach(clearTimeout);
    const to = !allCame;
    const n = rows.filter((r) => r.attended !== to).length;
    setRows((rs) => rs.map((r) => ({ ...r, attended: to })));
    setHint(to ? `Marked ${n} ${n === 1 ? "player" : "players"} present. Untick anyone who didn't come, then Save.` : "Cleared everyone. Tick who came, then Save.");
  };

  const markAll = () => {
    const todo = rows.map((r, i) => (r.attended && !r.paid ? i : -1)).filter((i) => i >= 0);
    if (!todo.length) {
      setHint("Everyone who came is already ticked as paid.");
      return;
    }
    timers.current.forEach(clearTimeout);
    // Tick the boxes one after another so it's easy to see what changed.
    timers.current = todo.map((i, k) =>
      window.setTimeout(() => set(i, { paid: true, amount: fee.toFixed(2) }), k * 40),
    );
    setHint(`Ticked Paid for ${todo.length} ${todo.length === 1 ? "player" : "players"} at ${money(fee)}. Check the list, then Save.`);
  };

  const save = () =>
    start(async () => {
      try {
        const r = await saveAttendance(
          sid,
          rows.map((x) => ({ id: x.id, attended: x.attended, paid: x.paid, amount: x.amount === "" ? null : Number(x.amount), paid_date: x.paid_date })),
        );
        if (!r.ok) return toast("Couldn't save. Reload and try again.", true);
        setHint("");
        setBase(rows);
        toast(r.changed ? `Saved ${r.changed} ${r.changed === 1 ? "change" : "changes"}` : "No changes to save");
        // The save already sends back the updated page; only change the address when leaving edit mode.
        if (location.pathname + location.search !== returnTo) router.replace(returnTo, { scroll: false });
      } catch (e) {
        toast(await saveFailed(e), true);
      }
    });

  const toDrive = async () => {
    setDrive("busy");
    try {
      const res = await fetch(`/api/drive/${sid}`, { method: "POST" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      toast("Saved to Google Drive");
      if (j.link) window.open(j.link, "_blank", "noopener");
    } catch (e) {
      toast((e as Error).message || "Couldn't save to Google Drive.", true);
    } finally {
      setDrive("idle");
    }
  };

  const n = calcRows.length;
  const came = calcRows.filter((r) => r.attended).length;
  const paidN = calcRows.filter((r) => r.status === PAID).length;
  const pend = calcRows.filter((r) => owes(r.status)).length;
  const expected = calcRows.reduce((a, r) => a + r.expected, 0);
  const collected = calcRows.reduce((a, r) => a + r.amount_paid, 0);
  const outstanding = calcRows.reduce((a, r) => a + r.outstanding, 0);
  const groups = STATUS_ORDER.map((st) => ({ st, names: calcRows.filter((r) => r.status === st).map((r) => r.player) })).filter((g) => g.names.length);

  const Box = ({ on, onClick, label }: { on: boolean; onClick?: () => void; label: string }) => (
    <button type="button" onClick={onClick} disabled={locked} aria-label={label} aria-pressed={on} className="flex h-11 w-11 items-center justify-center disabled:cursor-default">
      <span className={`flex h-6 w-6 items-center justify-center rounded-lg transition-all duration-150 ${on ? "scale-100 bg-club" : "scale-95 border-2 border-club/35"} ${locked ? "opacity-60" : ""}`}>
        {on && <Check className="h-4 w-4 text-onclub" />}
      </span>
    </button>
  );

  return (
    <>
      {!locked && (
        <>
          {/* Two quick actions. Different colours (teal = came, amber = paid) so one isn't pressed for the other. */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={toggleCame}
              disabled={!rows.length}
              className="flex h-[58px] items-center gap-2.5 rounded-[16px] border-[1.5px] border-club/60 bg-[rgba(13,148,136,0.08)] px-3 text-left text-club transition active:scale-[.97] hover:bg-[rgba(13,148,136,0.14)] dark:bg-[rgba(20,184,166,0.12)]"
            >
              <Check className="h-5 w-5 shrink-0" />
              <span className="min-w-0 leading-tight">
                <span className="block text-[15px] font-bold">{allCame ? "Clear all" : "All present"}</span>
                <span className="block truncate text-[12px] font-medium opacity-75">{allCame ? "Unmark everyone" : "Mark everyone"}</span>
              </span>
            </button>
            <button
              type="button"
              onClick={markAll}
              className="flex h-[58px] items-center gap-2.5 rounded-[16px] border-[1.5px] border-[#D97706]/60 bg-[rgba(245,158,11,0.10)] px-3 text-left text-[#B45309] transition active:scale-[.97] hover:bg-[rgba(245,158,11,0.16)] dark:border-[#FBBF24]/50 dark:bg-[rgba(251,191,36,0.10)] dark:text-[#FBBF24]"
            >
              <DoubleCheck />
              <span className="min-w-0 leading-tight">
                <span className="block text-[15px] font-bold">All paid</span>
                <span className="block truncate text-[12px] font-medium opacity-75">Full fee {money(fee)}</span>
              </span>
            </button>
          </div>
          {hint && <div className="animate-rise -mt-1.5 rounded-[14px] bg-[rgba(220,242,227,.85)] dark:bg-[#183D28] px-3.5 py-2.5 text-[13px] font-medium text-[#0F5132] dark:text-[#8FE0AE]">{hint}</div>}
        </>
      )}

      <section className={`glass overflow-hidden pt-1 ${locked ? "bg-[rgba(240,242,241,.6)] dark:bg-[rgba(20,26,22,.6)]" : ""}`}>
        <div className="flex items-center py-2 pl-4 pr-3 text-[11px] font-bold uppercase tracking-wide text-club-muted">
          <span className="flex-1">Player</span>
          <span className="w-11 text-center">Came</span>
          <span className="w-11 text-center">Paid</span>
          <span className="ml-1.5 w-[76px] text-right">Amount £</span>
        </div>
        {rows.map((r, i) => {
          const c = calcRows[i];
          return (
            <div key={r.id} className={`flex min-h-[56px] items-center border-t border-club/10 pl-4 pr-3 transition-opacity ${r.attended ? "" : "opacity-60"}`}>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[17px] font-semibold">{r.name}</div>
                <div className="text-[13px] text-club-muted">
                  {c.status === PART ? `Part paid · ${money(c.outstanding)} due` : c.status === PENDING ? `Owes ${money(c.outstanding)}` : c.status}
                  {/* Who set it: the player's own reply / "I've paid", or the manager. The manager's change always wins. */}
                  {r.paid && r.paid_by === "player" && base.find((b) => b.id === r.id)?.paid && <span className="font-semibold text-club"> · by player</span>}
                </div>
                {(r.reply || r.attended_by === "player") && (
                  <div className="text-[12px] text-club-muted">
                    {r.reply === "in" ? "Said available" : r.reply === "out" ? "Said not available" : ""}
                    {r.reply && r.attended_by === "player" ? " · " : ""}
                    {r.attended_by === "player" && !r.reply ? "Added by player" : ""}
                  </div>
                )}
              </div>
              <Box on={r.attended} label={`${r.name} came`} onClick={() => set(i, { attended: !r.attended })} />
              <Box on={r.paid} label={`${r.name} paid`} onClick={() => set(i, { paid: !r.paid, amount: !r.paid ? r.amount : r.amount === fee.toFixed(2) ? "" : r.amount })} />
              <input
                aria-label={`${r.name} amount paid`}
                inputMode="decimal"
                disabled={locked}
                placeholder={fee.toFixed(2)}
                value={r.amount}
                onChange={(e) => set(i, { amount: e.target.value.replace(/[^0-9.]/g, "") })}
                className="ml-1.5 h-[38px] w-[76px] rounded-[10px] border border-club/15 bg-white/85 px-2 text-right text-[17px] font-semibold tabular-nums outline-none focus:border-club/50 disabled:bg-transparent"
              />
            </div>
          );
        })}
        {rows.length === 0 && (
          <p className="border-t border-club/10 px-4 py-4 text-[15px] text-club-muted">No players in this session yet. Add the players who came below.</p>
        )}
        {!locked && (
          <div className="border-t border-club/10">
            {!addOpen ? (
              <button type="button" onClick={() => setAddOpen(true)} className="flex min-h-[52px] w-full items-center gap-2.5 px-4 text-[17px] font-semibold text-club active:bg-club/5">
                <Plus className="h-5 w-5" /> Add a player who came
              </button>
            ) : (
              <div className="flex flex-col gap-3 bg-club/[.03] px-4 py-3.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-[17px] font-semibold">Add club players who came</h3>
                  <button type="button" onClick={() => { setAddOpen(false); setPick(new Set()); setFind(""); }} className="min-h-[40px] px-2 text-[15px] font-semibold text-club-muted">Cancel</button>
                </div>
                {pool.length === 0 ? (
                  <p className="text-[15px] text-club-muted">Every active club player is already in this session. New players are added in Admin › Players.</p>
                ) : (
                  <>
                    {picked.length > 0 && (
                      <div className="flex flex-wrap gap-2" aria-label="Players to add">
                        {picked.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setPick((s) => { const x = new Set(s); x.delete(p.id); return x; })}
                            aria-label={`Remove ${p.name}`}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-club pl-3.5 pr-2.5 text-[15px] font-medium text-onclub active:scale-95"
                          >
                            {p.name} <span aria-hidden className="text-[17px] leading-none opacity-80">×</span>
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="relative">
                      <input
                        ref={searchRef}
                        type="search"
                        autoFocus
                        autoComplete="off"
                        enterKeyHint="search"
                        value={find}
                        onChange={(e) => setFind(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && matches[0]) {
                            e.preventDefault();
                            choose(matches[0].id);
                          }
                        }}
                        placeholder="Type a player's name"
                        aria-label="Search club players"
                        role="combobox"
                        aria-expanded={matches.length > 0}
                        aria-controls="club-matches"
                        className="field"
                      />
                      {term && (
                        <ul id="club-matches" role="listbox" className="mt-1.5 overflow-hidden rounded-xl border border-club/15 bg-white shadow-glass">
                          {matches.map((p) => (
                            <li key={p.id} role="option" aria-selected={false}>
                              <button type="button" onClick={() => choose(p.id)} className="flex min-h-[48px] w-full items-center justify-between gap-3 border-b border-club/10 px-3.5 text-left last:border-0 active:bg-club/5">
                                <span className="text-[17px]">{p.name}</span>
                                <span className="shrink-0 text-[13px] text-club-muted">{p.team}</span>
                              </button>
                            </li>
                          ))}
                          {matches.length === 0 && <li className="px-3.5 py-3 text-[15px] text-club-muted">No club player matches “{find.trim()}”.</li>}
                        </ul>
                      )}
                    </div>
                  </>
                )}
                <button type="button" onClick={addPlayers} disabled={adding || addCount === 0} className="btn-primary">
                  {adding ? "Adding…" : addCount ? `Add ${addCount} ${addCount === 1 ? "player" : "players"} as came` : "Pick players to add"}
                </button>
              </div>
            )}
          </div>
        )}
        {!locked && rows.length > 0 && (
          <p className="border-t border-club/10 px-4 pb-3.5 pt-2.5 text-[13px] leading-relaxed text-club-muted">
            Leave Amount empty to use the default fee. Type a figure only for a part payment or a different amount.
          </p>
        )}
      </section>

      {!locked && (
        <button className="btn-primary h-[52px] text-base" disabled={pending || !dirty} onClick={save}>
          {pending ? "Saving…" : dirty ? "Save attendance & payments" : "Saved · no changes"}
        </button>
      )}
      <div className="grid grid-cols-2 gap-2.5">
        <a href={`/api/export/${sid}`} className="btn-ghost whitespace-nowrap px-2 text-[15px]">
          <Download className="h-[18px] w-[18px]" /> Excel file
        </a>
        <button className="btn-ghost whitespace-nowrap px-2 text-[15px]" disabled={!driveReady || drive === "busy"} onClick={toDrive} title={driveReady ? undefined : "Google Drive isn't set up yet"}>
          <Cloud className="h-[18px] w-[18px]" /> {drive === "busy" ? "Saving…" : "Export to Drive"}
        </button>
      </div>
      {!driveReady && <p className="-mt-2 px-1 text-[13px] text-club-muted">Export to Drive switches on once Google Drive is set up.</p>}

      <section className="glass flex flex-col gap-3 p-4">
        <h2 className="h2">Session summary</h2>
        <div className="grid grid-cols-4 gap-2 [&>div]:px-2.5">
          <Metric label="Selected" value={n} />
          <Metric label="Attended" value={came} />
          <Metric label="Absent" value={n - came} />
          <Metric label="Paid" value={paidN} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Metric label="Pending payment" value={pend} tone={pend ? "amber" : undefined} />
          <Metric label="Expected" value={money(expected)} />
          <Metric label="Collected" value={money(collected)} tone="green" />
          <Metric label="Outstanding" value={money(outstanding)} tone={outstanding ? "red" : undefined} />
        </div>
      </section>

      <section className="glass overflow-hidden pt-4">
        <h2 className="h2 mx-4 mb-2.5">Players by payment status</h2>
        {groups.map((g) => (
          <div key={g.st} className="flex items-start gap-3 border-t border-club/10 px-4 py-3">
            <div className="w-[150px] shrink-0">
              <Pill kind={PILL[g.st]}>{g.st}</Pill>
            </div>
            <div className="flex-1 text-[15px] leading-snug">
              <strong>{g.names.length}</strong> · {g.names.join(", ")}
            </div>
          </div>
        ))}
      </section>
    </>
  );
}
