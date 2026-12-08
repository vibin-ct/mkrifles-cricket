"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveXI } from "@/app/actions";
import { shortDate } from "@/lib/format";
import { Check } from "./Icons";
import { RoleIcons } from "./Icons";
import { toast } from "./Flash";

export type XIRow = { id: number; name: string; role: string; played: number; last: string | null };

export default function PickXI({ mid, rows, chosen }: { mid: number; rows: XIRow[]; chosen: number[] }) {
  const router = useRouter();
  const [sel, setSel] = useState(() => new Set(chosen));
  const [pending, start] = useTransition();
  const dirty = useMemo(() => sel.size !== chosen.length || chosen.some((c) => !sel.has(c)), [sel, chosen]);
  const n = sel.size;

  const toggle = (id: number) =>
    setSel((s) => {
      const x = new Set(s);
      if (x.has(id)) x.delete(id);
      else x.add(id);
      return x;
    });

  const save = () =>
    start(async () => {
      try {
        await saveXI(mid, [...sel]);
        toast(`Saved · ${n} picked`);
        router.refresh();
      } catch {
        toast("Couldn't save. Try again.", true);
      }
    });

  return (
    <>
      <div className="glass sticky top-2 z-30 flex items-center gap-3 px-4 py-3">
        <div className="flex-1">
          <div className={`text-[22px] font-bold tabular-nums ${n === 11 ? "text-club" : n > 11 ? "text-club-red" : ""}`}>{n}/11</div>
          <div className="text-[13px] text-club-muted">{n > 11 ? `${n - 11} too many` : n === 11 ? "Full XI" : `${11 - n} to pick`}</div>
        </div>
        <button className="btn-primary" disabled={pending || !dirty} onClick={save}>
          {pending ? "Saving…" : "Save XI"}
        </button>
      </div>
      <p className="-mt-1 px-1 text-[13px] text-club-muted">Sorted by fewest games played, so everyone gets a fair go.</p>
      <section className="glass overflow-hidden">
        {rows.map((r) => {
          const on = sel.has(r.id);
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => toggle(r.id)}
              aria-pressed={on}
              className={`flex min-h-[58px] w-full items-center gap-3 border-t border-club/10 px-4 text-left transition-colors first:border-t-0 ${on ? "bg-club/[.07]" : "hover:bg-white/40"}`}
            >
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-all duration-150 ${on ? "bg-club" : "border-2 border-club/35"}`}>
                {on && <Check className="h-4 w-4 text-white" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 truncate text-[17px] font-semibold">
                  {r.name} <RoleIcons role={r.role} className="text-club-muted" />
                </span>
                <span className="block text-[13px] text-club-muted">{r.last ? `Last played ${shortDate(r.last)}` : "Not played yet"}</span>
              </span>
              <span className="text-right">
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
