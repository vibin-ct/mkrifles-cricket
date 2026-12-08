"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

type T = { id: number; text: string; bad?: boolean };

/** Toasts. Server actions redirect with ?msg=…; client code calls toast(). */
export function toast(text: string, bad = false) {
  window.dispatchEvent(new CustomEvent("mkr-toast", { detail: { text, bad } }));
}

export default function Flash() {
  const [items, setItems] = useState<T[]>([]);
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();

  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail as { text: string; bad?: boolean };
      const id = Date.now() + Math.random();
      setItems((x) => [...x, { id, ...d }]);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 2800);
    };
    window.addEventListener("mkr-toast", on);
    return () => window.removeEventListener("mkr-toast", on);
  }, []);

  useEffect(() => {
    const msg = sp.get("msg");
    const err = sp.get("err");
    if (!msg && !err) return;
    if (msg) toast(msg);
    if (err) toast(err, true);
    const p = new URLSearchParams(sp.toString());
    p.delete("msg");
    p.delete("err");
    const qs = p.toString();
    router.replace(qs ? `${path}?${qs}` : path, { scroll: false });
  }, [sp, router, path]);

  return (
    <div className="pointer-events-none fixed left-1/2 top-[max(12px,env(safe-area-inset-top))] z-50 flex w-[min(92vw,420px)] -translate-x-1/2 flex-col gap-2">
      {items.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`animate-rise glass px-4 py-3 text-[15px] font-semibold ${t.bad ? "text-club-red" : "text-club"}`}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}
