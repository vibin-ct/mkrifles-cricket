"use client";

/* Tells the server what was opened and what went wrong (Admin > Activity). Never waits, never complains. */
const send = (body: Record<string, unknown>) => {
  try {
    fetch("/api/activity", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => {});
  } catch {}
};

/* Screens opened wait until the page has settled and then go together, so they never compete with loading a page. */
const WAIT = 5_000;
let views: string[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
export function flushViews() {
  clearTimeout(timer);
  timer = undefined;
  if (views.length) send({ views });
  views = [];
}
export function reportView(path: string) {
  views.push(path);
  if (views.length >= 20) flushViews();
  else timer ??= setTimeout(flushViews, WAIT + Math.random() * WAIT); // spread out when everyone opens it at once
}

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
