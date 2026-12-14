"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { iPaid, iPaidMatch } from "@/app/actions";

/** "I've paid" asks once more in a pop-up, so a stray tap doesn't mark a session paid. */
export default function ConfirmPay({ session, when, amount, back, match }: { session: number; when: string; amount: string; back: string; match?: string }) {
  const [open, setOpen] = useState(false);
  const yes = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    yes.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [open]);

  return (
    <>
      <button type="button" className="btn-primary h-10 px-4 text-[15px]" onClick={() => setOpen(true)}>
        I&apos;ve paid
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 sm:items-center" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`pay-${session}`}
            className="glass w-full max-w-[420px] p-5 shadow-2xl"
            style={{ background: "rgb(var(--paper))" }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id={`pay-${session}`} className="text-[19px] font-bold">
              Confirm payment
            </h2>
            <p className="mt-2 text-[15px] text-club-ink2">
              Have you paid <strong>{amount}</strong> {match ? <>for the match <strong>{match}</strong> on</> : "for nets on"} <strong>{when}</strong>?
            </p>
            <p className="mt-1 text-[13px] text-club-muted">The {match ? "captain" : "nets manager"} will see it as paid by you, and can correct it.</p>
            <form action={match ? iPaidMatch : iPaid} className="mt-4 grid grid-cols-2 gap-2">
              <input type="hidden" name={match ? "match" : "session"} value={session} />
              <input type="hidden" name="back" value={back} />
              <button type="button" className="btn-ghost w-full" onClick={() => setOpen(false)}>
                Cancel
              </button>
              <Yes refEl={yes} />
            </form>
          </div>
        </div>
      )}
    </>
  );
}

function Yes({ refEl }: { refEl: React.RefObject<HTMLButtonElement | null> }) {
  const { pending } = useFormStatus();
  return (
    <button ref={refEl} className="btn-primary w-full" disabled={pending}>
      {pending ? "Saving…" : "Yes, I've paid"}
    </button>
  );
}
