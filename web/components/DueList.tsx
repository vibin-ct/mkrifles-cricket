"use client";

import { useState } from "react";

const SHOW = 4; // names shown before "+N more"

/** Compact "Due a game" card: small amber name chips, long lists folded. The captain picks the match and XI. */
export default function DueList({ people }: { people: { id: number; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const shown = open ? people : people.slice(0, SHOW);
  const more = people.length - SHOW;

  return (
    <section className="glass px-4 py-3">
      <div className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-club-muted">Due a game</div>
      <div className="flex flex-wrap gap-1.5">
        {shown.map((p) => (
          <span
            key={p.id}
            className="inline-flex h-6 items-center rounded-full bg-[#FEF3C7] px-2 text-[12px] font-medium text-[#B45309] dark:bg-[rgba(245,158,11,0.14)] dark:text-[#FBBF24]"
          >
            {p.name}
          </span>
        ))}
        {more > 0 && (
          <button
            type="button"
            onClick={() => setOpen((x) => !x)}
            aria-expanded={open}
            className="inline-flex h-6 items-center rounded-full border border-club/15 px-2 text-[12px] font-semibold text-club-muted dark:border-[rgba(255,255,255,0.1)]"
          >
            {open ? "Show less" : `+${more} more`}
          </button>
        )}
      </div>
    </section>
  );
}
