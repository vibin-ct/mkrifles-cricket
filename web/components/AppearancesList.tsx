"use client";

import { useDeferredValue, useState } from "react";
import { shortDate } from "@/lib/format";
import { RoleIcons } from "./Icons";
import { Bar } from "./ui";

export type AppRow = { id: number; name: string; role: string; n: number; last: string | null; pct: number; due: boolean };

/**
 * Appearances by player, with one "up to N games" slider (always from 0).
 * The handle glides freely while dragging and snaps to a whole game on release. The list follows
 * through useDeferredValue, so filtering never holds up the drag.
 */
export default function AppearancesList({ rows, played }: { rows: AppRow[]; played: number }) {
  const [pos, setPos] = useState(played); // handle position, may be fractional while dragging
  const upTo = Math.round(pos);
  const deferred = useDeferredValue(upTo);
  const shown = deferred >= played ? rows : rows.filter((r) => r.n <= deferred);
  const all = upTo >= played;
  const snap = () => setPos(Math.round(pos));

  return (
    <section className="glass overflow-hidden">
      {played > 0 && (
        <div className="border-b border-club/10 px-4 pb-3 pt-3.5">
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[15px]">
            <span className="text-club-muted">
              {all ? "All players" : <>Up to <strong className="font-semibold tabular-nums text-club-ink">{upTo}</strong> {upTo === 1 ? "game" : "games"}</>}
            </span>
            <span className="text-[13px] tabular-nums text-club-muted">
              {shown.length} of {rows.length}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={played}
            step="any"
            value={pos}
            onChange={(e) => setPos(Number(e.target.value))}
            onPointerUp={snap}
            onTouchEnd={snap}
            onKeyUp={snap}
            onBlur={snap}
            aria-label="Show players with up to this many games"
            aria-valuetext={all ? "All players" : `Up to ${upTo} games`}
            className="ios-range"
            style={{ ["--f" as string]: played ? pos / played : 1 }}
          />
          <div className="flex justify-between px-[3px] text-[12px] tabular-nums text-club-muted">
            <span>0</span>
            <span>{played}</span>
          </div>
        </div>
      )}

      {shown.length === 0 && <p className="px-4 py-5 text-center text-[15px] text-club-muted">No players with {upTo === 0 ? "no games" : `up to ${upTo}`} yet.</p>}
      {shown.map((r) => (
        <div key={r.id} className="border-t border-club/10 px-4 py-3 first:border-t-0">
          <div className="mb-1.5 flex items-center gap-2">
            <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-[17px] font-semibold">
              {r.name} <RoleIcons role={r.role} className="text-club-muted" />
            </span>
            <span className="text-[15px] font-bold tabular-nums">
              {r.n}
              <span className="font-normal text-club-muted">/{played}</span>
            </span>
          </div>
          <Bar pct={r.pct} tone={r.due ? "amber" : "green"} />
          <div className="mt-1 text-[13px] text-club-muted">{r.last ? `Last played ${shortDate(r.last)}` : "Not played yet"}</div>
        </div>
      ))}
    </section>
  );
}
