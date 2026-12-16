"use client";

import { useState } from "react";
import { shortDate } from "@/lib/format";
import { RoleIcons, Search } from "./Icons";
import { Bar, Pill } from "./ui";

export type AppRow = { id: number; name: string; role: string; n: number; last: string | null; pct: number; bucket: "under" | "balanced" | "regular" };

const BUCKETS = [
  { k: "all", label: "All" },
  { k: "under", label: "Underplayed" },
  { k: "balanced", label: "Balanced" },
  { k: "regular", label: "Regulars" },
] as const;
type B = (typeof BUCKETS)[number]["k"];

/** Games per player: fairness filter pills, fewest/most-first sort and a name search. */
export default function AppearancesList({ rows, played }: { rows: AppRow[]; played: number }) {
  const [bucket, setBucket] = useState<B>("all");
  const [fewest, setFewest] = useState(true);
  const [searching, setSearching] = useState(false);
  const [find, setFind] = useState("");

  const inBucket = (k: B) => (k === "all" ? rows : rows.filter((r) => r.bucket === k));
  const term = find.trim().toLowerCase();
  const shown = inBucket(bucket)
    .filter((r) => !term || r.name.toLowerCase().includes(term))
    .sort((a, b) => (fewest ? a.n - b.n : b.n - a.n) || (a.last ?? "").localeCompare(b.last ?? "") || a.name.localeCompare(b.name));

  const pillCls = (k: B, on: boolean) =>
    on
      ? "bg-cta text-oncta"
      : k === "under"
        ? "bg-[#FEF3C7] text-[#B45309] dark:bg-[rgba(245,158,11,0.16)] dark:text-[#FBBF24]"
        : "border border-club/10 bg-white text-club-ink2 dark:border-[rgba(255,255,255,0.08)] dark:bg-[rgba(255,255,255,0.06)]";

  return (
    <>
      <div className="-mt-1 flex flex-col gap-2">
        {/* Runs to the screen edges, so a pill scrolls off the screen instead of being cut at the margin. */}
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label="Filter by fairness">
          {BUCKETS.map((b) => {
            const on = bucket === b.k;
            return (
              <button
                key={b.k}
                type="button"
                onClick={(e) => {
                  setBucket(b.k);
                  e.currentTarget.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
                }}
                aria-pressed={on}
                className={`h-8 shrink-0 whitespace-nowrap rounded-full px-3 text-[14px] font-semibold transition active:scale-95 ${pillCls(b.k, on)}`}
              >
                {b.label} <span className="tabular-nums opacity-80">({inBucket(b.k).length})</span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setFewest((x) => !x)}
            className="-ml-1 inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-3 text-[14px] font-semibold text-club transition hover:bg-club/5"
            aria-label={`Sorted ${fewest ? "fewest" : "most"} games first. Tap to swap.`}
          >
            <span aria-hidden>⇅</span> {fewest ? "Fewest first" : "Most first"}
          </button>
          {searching && (
            <input
              autoFocus
              value={find}
              onChange={(e) => setFind(e.target.value)}
              placeholder="Search players"
              aria-label="Search players"
              className="field h-9 min-w-0 flex-1 rounded-full text-[17px]"
            />
          )}
          <button
            type="button"
            onClick={() => {
              setSearching((x) => !x);
              setFind("");
            }}
            aria-pressed={searching}
            aria-label="Search players"
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition ${
              searching ? "border-transparent bg-cta text-oncta" : "border-club/10 bg-white text-club-ink2 dark:border-[rgba(255,255,255,0.08)] dark:bg-[rgba(255,255,255,0.06)]"
            }`}
          >
            <Search className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>

      <section className="glass overflow-hidden">
        {shown.length === 0 && <p className="px-4 py-5 text-center text-[15px] text-club-muted">No players here.</p>}
        {shown.map((r) => (
          <div key={r.id} className="border-t border-club/10 px-4 py-3 first:border-t-0 dark:border-[rgba(255,255,255,0.06)]">
            <div className="mb-1.5 flex items-center gap-2">
              <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-[17px] font-semibold">
                {r.name} <RoleIcons role={r.role} className="text-club-muted" />
              </span>
              {r.bucket === "under" && <Pill kind="part">Due a game</Pill>}
              <span className="text-[15px] font-bold tabular-nums">
                {r.n}
                <span className="font-normal text-club-muted">/{played}</span>
              </span>
            </div>
            <Bar pct={r.pct} tone={r.bucket === "under" ? "amber" : "green"} />
            <div className="mt-1 text-[13px] text-club-muted">{r.last ? `Last played ${shortDate(r.last)}` : "Not played yet"}</div>
          </div>
        ))}
      </section>
    </>
  );
}
