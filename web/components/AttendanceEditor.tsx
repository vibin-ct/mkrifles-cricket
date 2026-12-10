"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveAttendance } from "@/app/actions";
import { money } from "@/lib/format";
import { ABSENT, ABSENT_PAID, calc, owes, PAID, PART, PENDING, STATUS_ORDER, UPCOMING, NO_FEE } from "@/lib/rules";
import { Check, Cloud, Download, DoubleCheck } from "./Icons";
import { saveFailed } from "@/lib/version";
import { toast } from "./Flash";
import { Metric, Pill } from "./ui";

export type EditRow = { id: number; name: string; attended: boolean; paid: boolean; amount: number; paid_date: string | null };
type R = { id: number; name: string; attended: boolean; paid: boolean; amount: string; paid_date: string | null };

const PILL: Record<string, string> = { [PENDING]: "due", [PART]: "part", [PAID]: "paid", [NO_FEE]: "grey", [ABSENT]: "grey", [ABSENT_PAID]: "blue", [UPCOMING]: "blue" };

export default function AttendanceEditor({
  sid,
  fee,
  date,
  rows: initial,
  locked,
  driveReady,
  returnTo,
}: {
  sid: number;
  fee: number;
  date: string;
  rows: EditRow[];
  locked: boolean;
  driveReady: boolean;
  returnTo: string;
}) {
  const router = useRouter();
  const start0 = () => initial.map((r) => ({ ...r, amount: r.amount > 0 ? r.amount.toFixed(2) : "" }));
  const [rows, setRows] = useState<R[]>(start0);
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
  const dirty = useMemo(() => JSON.stringify(rows) !== JSON.stringify(start0()), [rows]); // eslint-disable-line react-hooks/exhaustive-deps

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
        setHint("");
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
        {on && <Check className="h-4 w-4 text-white" />}
      </span>
    </button>
  );

  return (
    <>
      {!locked && (
        <>
          <button type="button" onClick={markAll} className="btn h-[50px] w-full border-[1.5px] border-club bg-white/75 text-club hover:bg-white">
            <DoubleCheck /> Mark all attended as paid (full fee)
          </button>
          {hint && <div className="animate-rise -mt-1.5 rounded-[14px] bg-[rgba(220,242,227,.85)] px-3.5 py-2.5 text-[13px] font-medium text-[#0F5132]">{hint}</div>}
        </>
      )}

      <section className={`glass overflow-hidden pt-1 ${locked ? "bg-[rgba(240,242,241,.6)]" : ""}`}>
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
                </div>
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
        {!locked && (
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
