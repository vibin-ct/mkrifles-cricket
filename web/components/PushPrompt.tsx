"use client";

import { useEffect, useRef, useState } from "react";
import { alreadyAsked, markAsked, register, supported, turnedOff, turnOnPush } from "@/lib/pushclient";
import { toast } from "./Flash";

/**
 * Notifications are on by default, as far as phones allow: they insist on one tap from the player, so the app asks
 * once, the first time the app is opened on that phone, and never again whatever they answer (Me has the switch).
 * Where the phone already allows it, this registers quietly. A player who turned notifications off on Me is left alone.
 */
export default function PushPrompt({ publicKey, member }: { publicKey: string; member: number }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const yes = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // An iPhone in Safari has no PushManager, so it is only asked in the home-screen app.
    if (!supported() || turnedOff() || Notification.permission === "denied") return;
    if (Notification.permission === "default") {
      if (!alreadyAsked()) {
        markAsked();
        setOpen(true);
      }
      return;
    }
    // Allowed already: make sure this phone is registered to whoever is signed in now. Once per visit.
    const key = `mkr-push-synced-${member}`;
    try {
      if (sessionStorage.getItem(key)) return;
    } catch {}
    register(publicKey)
      .then((e) => {
        if (!e) sessionStorage.setItem(key, "1");
      })
      .catch(() => {});
  }, [publicKey, member]);

  const later = () => setOpen(false);
  useEffect(() => {
    if (!open) return;
    yes.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && later();
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [open]);

  const turnOn = async () => {
    setBusy(true);
    const r = await turnOnPush(publicKey);
    setBusy(false);
    setOpen(false);
    if (r.state === "on") toast("Notifications are on");
    else if (r.error) toast(r.error, true);
  };

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="push-title"
        className="glass mb-[env(safe-area-inset-bottom)] w-full max-w-[420px] p-5 shadow-2xl"
        style={{ background: "rgb(var(--paper))" }}
      >
        <h2 id="push-title" className="text-[19px] font-bold">Get club notifications</h2>
        <p className="mt-2 text-[15px] text-club-ink2">New nets sessions, when you&apos;re picked for a match, and match fees to pay.</p>
        <p className="mt-1 text-[13px] text-club-muted">Tap Turn on, then Allow. You can change this any time in Me.</p>
        <button ref={yes} type="button" className="btn-primary mt-4 w-full" onClick={turnOn} disabled={busy}>
          {busy ? "One moment…" : "Turn on"}
        </button>
        <button type="button" className="mt-1 h-11 w-full text-[15px] font-semibold text-club-muted" onClick={later} disabled={busy}>
          Not now
        </button>
      </div>
    </div>
  );
}
