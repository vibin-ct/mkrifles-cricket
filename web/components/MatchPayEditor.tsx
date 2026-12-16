"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveMatchPayments } from "@/app/actions";
import { money } from "@/lib/format";
import { saveFailed } from "@/lib/version";
import { toast } from "./Flash";
import { Check, DoubleCheck } from "./Icons";
import { Metric } from "./ui";

export type PayRow = { id: number; name: string; paid: boolean; paid_by: string | null };

/** Match fee tracker: one Paid tick per picked player, All paid, Save. A player's own "I've paid" shows here ticked. */
export default function MatchPayEditor({ mid, fee, rows: initial }: { mid: number; fee: number; rows: PayRow[] }) {
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [base, setBase] = useState(initial);
  const [pending, start] = useTransition();
  const dirty = rows.some((r, i) => r.paid !== base[i]?.paid);
  const paid = rows.filter((r) => r.paid).length;
  const allPaid = rows.length > 0 && paid === rows.length;

  const setAll = (paid: boolean) => setRows((rs) => rs.map((r) => ({ ...r, paid })));

  const save = () =>
    start(async () => {
      try {
        const r = await saveMatchPayments(mid, rows.map((x) => ({ id: x.id, paid: x.paid })));
        if (!r.ok) return toast(r.error ?? "Couldn't save. Reload and try again.", true);
        const next = rows.map((x, i) => (x.paid !== base[i]?.paid ? { ...x, paid_by: "captain" } : x));
        setRows(next);
        setBase(next);
        toast(r.changed ? `Saved · ${paid} of ${rows.length} paid` : "Nothing changed");
        router.refresh();
      } catch (e) {
        toast(await saveFailed(e), true);
      }
    });

  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <Metric label="Picked" value={rows.length} />
        <Metric label="Paid" value={paid} tone="green" />
        <Metric label="Owed" value={money((rows.length - paid) * fee)} tone={paid < rows.length ? "amber" : undefined} />
      </div>
      {allPaid ? (
        // Status: only when nobody owes anything.
        <div
          role="status"
          className="flex min-h-[58px] items-center gap-2.5 rounded-[16px] border-[1.5px] border-[#D97706]/60 bg-[rgba(245,158,11,0.10)] pl-3 text-[#B45309] dark:border-[#FBBF24]/50 dark:bg-[rgba(251,191,36,0.10)] dark:text-[#FBBF24]"
        >
          <DoubleCheck />
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block text-[15px] font-bold">All paid</span>
            <span className="block truncate text-[12px] font-medium opacity-80">Everyone paid {money(fee)}</span>
          </span>
          <button type="button" onClick={() => setAll(false)} className="h-11 shrink-0 px-4 text-[14px] font-semibold text-club-muted">
            Clear all
          </button>
        </div>
      ) : (
        // Shortcut: ticks everyone, nothing is saved until Save.
        <button type="button" onClick={() => setAll(true)} className="btn-ghost flex w-full items-center justify-center gap-2">
          <DoubleCheck /> Mark everyone as paid
        </button>
      )}
      <section className="glass overflow-hidden">
        <div className="flex items-center px-4 py-2 text-[13px] font-semibold text-club-muted">
          <span className="flex-1">Player</span>
          <span className="w-11 text-center">Paid</span>
        </div>
        {rows.map((r, i) => (
          <div key={r.id} className="flex min-h-[56px] items-center border-t border-club/10 pl-4 pr-3">
            <div className="min-w-0 flex-1">
              <div className="truncate text-[17px] font-semibold">{r.name}</div>
              <div className="text-[13px] text-club-muted">
                {r.paid ? `Paid ${money(fee)}` : `Owes ${money(fee)}`}
                {r.paid && base[i]?.paid && r.paid_by === "player" && <span className="font-semibold text-club"> · by player</span>}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, paid: !x.paid } : x)))}
              aria-label={`${r.name} paid`}
              aria-pressed={r.paid}
              className="flex h-11 w-11 items-center justify-center"
            >
              <span className={`flex h-6 w-6 items-center justify-center rounded-lg transition-all duration-150 ${r.paid ? "scale-100 bg-club" : "scale-95 border-2 border-club/35"}`}>
                {r.paid && <Check className="h-4 w-4 text-onclub" />}
              </span>
            </button>
          </div>
        ))}
      </section>
      <button type="button" onClick={save} disabled={!dirty || pending} className="btn-primary w-full">
        {pending ? "Saving…" : dirty ? "Save payments" : "Saved"}
      </button>
    </>
  );
}
