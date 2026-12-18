"use client";

import { useState } from "react";
import { dayLabel, plural, shortDate } from "@/lib/format";

/** Players per day, one bar a day. Tap or point at a bar to read it. n is null before counting began. */
export default function TrendBars({ line }: { line: { day: string; n: number | null }[] }) {
  const [at, setAt] = useState<number | null>(null);
  const i = at ?? line.length - 1;
  const top = Math.max(1, ...line.map((d) => d.n ?? 0));
  const pick = line[i];
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[15px]" aria-live="polite">
        <b className="tabular-nums">{pick.n == null ? "Not counted yet" : plural(pick.n, "player")}</b>{" "}
        <span className="text-club-muted">{i === line.length - 1 ? "today" : dayLabel(pick.day)}</span>
      </p>
      <div className="relative flex h-[112px] items-end border-b border-club/20" onMouseLeave={() => setAt(null)}>
        <span aria-hidden className="pointer-events-none absolute inset-x-0 top-3 border-t border-club/10" />
        <span aria-hidden className="pointer-events-none absolute right-0 top-[-5px] text-[11px] tabular-nums text-club-muted">{top}</span>
        {line.map((d, k) => (
          <button
            key={d.day}
            type="button"
            onClick={() => setAt(k)}
            onMouseEnter={() => setAt(k)}
            onFocus={() => setAt(k)}
            aria-label={`${dayLabel(d.day)}: ${d.n == null ? "not counted yet" : plural(d.n, "player")}`}
            className="flex h-full min-w-0 flex-1 items-end justify-center px-px"
          >
            <span
              className={`block w-full max-w-[22px] rounded-t-[4px] bg-club transition-opacity ${k === i ? "" : "opacity-55"}`}
              style={{ height: d.n ? Math.max(4, (d.n / top) * 100) : 0 }}
            />
          </button>
        ))}
      </div>
      <div className="flex justify-between text-[12px] text-club-muted">
        <span>{shortDate(line[0].day)}</span>
        <span>Today</span>
      </div>
    </div>
  );
}
