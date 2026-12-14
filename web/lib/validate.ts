// Input checks shared by server actions and API routes. Everything from a browser is untrusted:
// forms and server-action arguments can be sent by hand, bypassing the app's own screens.

/** Longest text each field can hold (matches the database column sizes, or a sensible cap for free text). */
export const MAX = { name: 100, contact: 100, venue: 100, opponent: 100, season: 20, notes: 2000, password: 200 } as const;
/** Upper bounds for money, so a typo (or a hand-made request) can't store absurd values. */
export const MAX_FEE = 1000;
export const MAX_AMOUNT = 10_000;
/** Most players one request may name (a club squad is far smaller). */
export const MAX_IDS = 500;

/**
 * Same-site path to go to after unlocking. Only "/something" is allowed: not "//host", not "/\host"
 * (browsers treat a backslash like a slash, so "/\evil.com" would leave the site), and no control characters.
 */
export function safeNext(n: string): string {
  if (typeof n !== "string" || !n.startsWith("/") || n.startsWith("//")) return "/";
  if (/[\\\u0000-\u001f\u007f]/.test(n)) return "/";
  return n.slice(0, 500);
}

/** A database id: a whole number from 1 up, else null. */
export function posInt(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d{1,10}$/.test(v.trim()) ? Number(v.trim()) : NaN;
  return Number.isSafeInteger(n) && n > 0 && n <= 2_147_483_647 ? n : null;
}

/** A list of ids: drops anything that isn't one, removes repeats, caps the length. */
export function idList(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  const out = new Set<number>();
  for (const x of v) {
    const n = posInt(x);
    if (n) out.add(n);
    if (out.size >= MAX_IDS) break;
  }
  return [...out];
}

/** Money between 0 and max (finite), rounded to pence; anything else gives null. */
export function amount(v: unknown, max: number): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > max) return null;
  return Math.round(n * 100) / 100;
}

/** A real calendar date written as YYYY-MM-DD (years 2000–2100). */
export function isDate(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  const y = Number(v.slice(0, 4));
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && y >= 2000 && y <= 2100;
}

/** Trimmed text with control characters removed; null when longer than max. */
export function clean(v: unknown, max: number): string | null {
  const t = String(v ?? "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim();
  return t.length > max ? null : t;
}
