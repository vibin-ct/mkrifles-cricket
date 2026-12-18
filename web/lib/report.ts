"use client";

/* Tells the server what was opened and what went wrong (Admin > Activity). Never waits, never complains. */
const send = (body: Record<string, unknown>) => {
  try {
    fetch("/api/activity", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => {});
  } catch {}
};

export const reportView = (path: string) => send({ view: path });

let sent = 0;
export function reportProblem(kind: "save" | "screen", e: unknown) {
  const err = e as (Error & { digest?: string }) | undefined;
  // An error with a digest happened on the server, which has already noted it. Offline isn't a fault.
  if (err?.digest || !navigator.onLine || sent >= 10) return;
  sent++;
  send({
    kind,
    at: location.pathname,
    message: String(err?.message ?? e ?? "").slice(0, 1000),
    stack: String(err?.stack ?? "").slice(0, 6000),
    build: process.env.NEXT_PUBLIC_BUILD,
  });
}
