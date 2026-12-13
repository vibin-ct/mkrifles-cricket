"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * iOS segmented control: grey track, white "thumb" with a soft shadow that slides to the tapped
 * segment straight away (before the next page has loaded), like UISegmentedControl.
 */
export default function Segmented({ items, label }: { items: { href: string; label: string }[]; label: string }) {
  // Read the address directly, so the right segment shows even on the loading screen.
  const path = usePathname();
  const at = Math.max(0, items.findIndex((i) => i.href.split("?")[0] === path));
  const [sel, setSel] = useState(at);
  useEffect(() => setSel(at), [at]);
  const n = items.length;

  return (
    <nav className="relative mb-4 flex h-9 rounded-[10px] bg-[rgba(118,118,128,0.12)] p-[2px] dark:rounded-full dark:bg-[rgba(255,255,255,0.08)]" aria-label={label}>
      <span
        aria-hidden
        className="absolute bottom-[2px] top-[2px] rounded-[8px] bg-white dark:rounded-full dark:bg-[rgba(255,255,255,0.16)] shadow-[0_3px_8px_rgba(0,0,0,0.12),0_3px_1px_rgba(0,0,0,0.04)] transition-transform duration-300 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
        style={{ left: 2, width: `calc((100% - 4px) / ${n})`, transform: `translateX(${sel * 100}%)` }}
      />
      {items.map((it, i) => {
        const on = i === sel;
        return (
          <Link
            key={it.href}
            href={it.href}
            onClick={() => setSel(i)}
            aria-current={i === at ? "page" : undefined}
            className={`relative z-10 flex flex-1 items-center justify-center text-[13px] tracking-[-0.08px] text-club-ink transition-[font-weight] ${on ? "font-semibold" : "font-medium"}`}
          >
            {it.label}
            {/* hairline separators between unselected segments, as on iOS */}
            {i > 0 && i !== sel && i - 1 !== sel && <span aria-hidden className="absolute left-0 top-1/2 h-3 w-px -translate-y-1/2 bg-[rgba(60,60,67,0.18)] dark:bg-[rgba(235,235,245,0.16)]" />}
          </Link>
        );
      })}
    </nav>
  );
}
