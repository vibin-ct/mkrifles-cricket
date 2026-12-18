/*
 * Rules for the Activity page (Admin): which screen an address is, how a problem's text is cleaned before it is
 * stored, and how "how often do they use it" is worked out. No database here, so it is easy to test.
 */

/** Screen names by address. Addresses not listed are "Other", so nothing private (like a reset link) is ever stored. */
const SCREENS: [string, string][] = [
  ["/club/matches", "My matches"],
  ["/club/payments", "My payments"],
  ["/club", "My Club"],
  ["/fixtures", "Fixtures"],
  ["/me", "Me"],
  ["/nets/session", "Session form"],
  ["/nets/attendance", "Attendance"],
  ["/nets/dashboard", "Insights"],
  ["/nets", "Nets sessions"],
  ["/team/xi", "Pick XI"],
  ["/team/appearances", "Games played"],
  ["/team/payments", "Match payments"],
  ["/team", "Match days"],
  ["/admin/activity", "Activity"],
  ["/admin", "Admin"],
  ["/signin", "Sign in"],
  ["/register", "Sign up"],
  ["/pending", "Waiting for approval"],
  ["/forgot", "Forgot password"],
  ["/reset", "Reset password"],
  ["/confirm", "Confirm password"],
  ["/setup", "Set-up"],
  ["/api/export", "Excel export"],
  ["/api/drive", "Google Drive export"],
  ["/api/me/export", "Download my data"],
  ["/api/club/replies", "Live replies"],
  ["/api/cron", "Reminders"],
];
export function screenOf(address: unknown): string {
  const p = String(address ?? "").split(/[?#]/)[0];
  return SCREENS.find(([s]) => p === s || p.startsWith(s + "/"))?.[1] ?? "Other";
}

export type Kind = "save" | "screen" | "server" | "connection";
export const KINDS: readonly Kind[] = ["save", "screen", "server", "connection"];

/** Not faults: refused access, or a copy of the app from before the last update (it reloads itself). */
const EXPECTED = /^Locked\.|Failed to find Server Action|ChunkLoadError|Loading (css )?chunk|^Script error|ResizeObserver loop|AbortError|aborted|NEXT_REDIRECT|NEXT_NOT_FOUND/i;
export const isExpected = (message: string) => EXPECTED.test(message);

/** A lost signal or a database that didn't answer: worth seeing, but there is nothing in the code to fix. */
const CONNECTION = /Failed to fetch|Load failed|NetworkError|network connection|Database did not answer|CONNECT(ION)?_|ECONNRESET|ETIMEDOUT|ENOTFOUND|max clients|terminating connection/i;
export const isConnection = (message: string) => CONNECTION.test(message);

/**
 * A problem's text with anything personal taken out: emails, links, long numbers and quoted values. Names of
 * code things (a column, the property being read) stay, because they say what went wrong. Plain characters only.
 */
export function safeText(raw: unknown, max = 200): string {
  return String(raw ?? "")
    .slice(0, 2000)
    .split("\n")[0]
    .replace(/\b(column|relation|table|constraint|function) "(\w{1,60})"/gi, "$1 $2")
    .replace(/\(reading '(\w{1,40})'\)/g, "(reading $1)")
    .replace(/https?:\/\/\S+/gi, "(link)")
    .replace(/[^\s@]+@[^\s@]+/g, "(email)")
    .replace(/"[^"]*"?|'[^']*'(?!\w)|`[^`]*`?/g, "(value)")
    .replace(/\+?\d[\d\s-]{3,}\d/g, "(number)")
    .replace(/[^\w .,:;()$/-]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** Where in the app's own files it happened: at most 6 "function file:line:column" entries, nothing else. */
export function safeStack(raw: unknown): string {
  const out: string[] = [];
  for (const line of String(raw ?? "").slice(0, 8000).split("\n")) {
    const at = /([\w./[\]()%-]+\.(?:js|ts|tsx|mjs)):(\d+):(\d+)/.exec(line);
    if (!at) continue;
    const fn = /at (?:async )?([\w$.]{1,60}) \(/.exec(line)?.[1] ?? /^([\w$.]{1,60})@/.exec(line.trim())?.[1] ?? "";
    const file = at[1].split("/").slice(-3).join("/").replace(/^\(+/, "").slice(-90);
    out.push(`${fn} ${file}:${at[2]}:${at[3]}`.trim());
    if (out.length === 6) break;
  }
  return out.join("\n");
}

/** "iPhone", "Android"… from the browser's description of itself. */
export function deviceOf(ua: string | null | undefined): string {
  const u = ua ?? "";
  return /iPhone|iPod/.test(u) ? "iPhone" : /iPad/.test(u) ? "iPad" : /Android/.test(u) ? "Android" : /Windows/.test(u) ? "Windows" : /Macintosh/.test(u) ? "Mac" : "Other";
}

const DAY = 864e5;
const n = (d: string) => Date.parse(`${d}T12:00:00Z`) / DAY;
/**
 * Share of days a player opened the app between two dates (inclusive), counting only days they could have:
 * since they joined and since the app started counting. Null when there were none.
 */
export function shareOfDays(used: number, from: string, to: string, since: string): { of: number; pct: number } | null {
  const start = Math.max(n(from), n(since));
  const of = Math.round(n(to) - start) + 1;
  if (!(of > 0)) return null;
  return { of, pct: Math.min(100, Math.round((used / of) * 100)) };
}

/** "just now", "5 min ago", "3 hours ago", "2 days ago". */
export function ago(at: string | null | undefined, now = Date.now()): string {
  const t = at ? Date.parse(at) : NaN;
  if (!Number.isFinite(t)) return "never";
  const m = Math.floor((now - t) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} ${h === 1 ? "hour" : "hours"} ago`;
  const d = Math.floor(h / 24);
  return `${d} ${d === 1 ? "day" : "days"} ago`;
}
