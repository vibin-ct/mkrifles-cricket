import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, cookieOpts, fresh, MEMBER_COOKIE, memberCookieOpts, read, readData, sign } from "@/lib/session";

/*
 * Content Security Policy: the page may only load scripts, styles, images and data from this site.
 * Inline scripts run only with this page's one-time code (nonce), so a script someone managed to inject
 * would not run. Next.js reads the code from the request header and puts it on its own scripts.
 * Inline styles are still allowed (style attributes); 'unsafe-eval' only in dev (hot reload).
 */
const dev = process.env.NODE_ENV !== "production";
const csp = (nonce: string) =>
  [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'${dev ? " 'unsafe-eval'" : ""}`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${dev ? " ws: wss:" : ""}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

// On every page visit: drop idle unlocks and slide the 30-minute window for the ones still active,
// and keep a personal sign-in going for another 6 months.
export async function middleware(req: NextRequest) {
  const raw = req.cookies.get(COOKIE)?.value;
  const member = req.cookies.get(MEMBER_COOKIE)?.value;
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const policy = csp(nonce);
  const headers = new Headers(req.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", policy);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("Content-Security-Policy", policy);
  if (raw) {
    const s = fresh(await read(raw));
    const now = Date.now();
    if (s.nets) s.nets = now;
    if (s.admin) s.admin = now;
    res.cookies.set(COOKIE, await sign(s), cookieOpts);
  }
  // A phone let in by its sign-up ticket (lib/ticket.ts) stays in the same way.
  const ticket = req.cookies.get("mkr_wait")?.value;
  if (ticket) res.cookies.set("mkr_wait", ticket, memberCookieOpts);
  // Only a genuine cookie is renewed; the server still checks it against the database on every page.
  if (member && typeof (await readData(member)).m === "number") res.cookies.set(MEMBER_COOKIE, member, memberCookieOpts);
  return res;
}

export const config = {
  // api/club/ is the live "who's available" check: it runs by itself, so it must not count as activity (or cost a step).
  // api/activity is the app's own note of which screen was opened.
  matcher: ["/((?!_next/|api/club/|api/activity|icons/|sw.js|manifest.webmanifest|favicon.ico).*)"],
};
