import "server-only";
import crypto from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { q, tx } from "./db";
import { COOKIE, cookieOpts, fresh, read, sign, type Area, type Sess } from "./session";
import { accountsOn, getMember, homeFor, memberCan, waiting, type Member } from "./members";

/** Areas a page or action can need. "team" = Pick XI etc.; before accounts it was open to anyone with the app. */
export type Gate = Area | "team";

/* Passwords: scrypt (N=16384, r=8, p=1, 32 bytes) with a random salt, stored as "scrypt$salt$hash".
   Same format as the Streamlit app, so both apps accept the same passwords.
   Worked out on a background thread: it is slow on purpose, and must not hold up everyone else's pages. */
export async function hashPw(pw: string, salt?: Buffer): Promise<string> {
  const s = salt ?? crypto.randomBytes(16);
  const h = await new Promise<Buffer>((ok, no) =>
    crypto.scrypt(pw, s, 32, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? no(e) : ok(k))),
  );
  return `scrypt$${s.toString("hex")}$${h.toString("hex")}`;
}

export async function checkPw(pw: string, stored: string | undefined): Promise<boolean> {
  if (!pw || !stored || pw.length > 200) return false;
  const parts = stored.split("$");
  if (parts.length !== 3 || !/^[0-9a-f]{32}$/.test(parts[1])) return false;
  const a = Buffer.from(await hashPw(pw, Buffer.from(parts[1], "hex")));
  const b = Buffer.from(stored);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** The ADMIN_PASSWORD (or APP_PASSWORD) setting always unlocks Admin, so the club can't get locked out. */
export function recoveryOk(pw: string): boolean {
  const r = process.env.ADMIN_PASSWORD || process.env.APP_PASSWORD;
  if (!r || !pw) return false;
  // Compare hashes, so neither the content nor the length of the secret leaks through timing.
  const a = crypto.createHash("sha256").update(pw).digest();
  const b = crypto.createHash("sha256").update(r).digest();
  return crypto.timingSafeEqual(a, b);
}

async function loadSettings(): Promise<Record<string, string>> {
  let rows = await q("select name, value from settings");
  if (!rows.length) {
    // Fresh database: take the starting passwords from the environment.
    const app = process.env.APP_PASSWORD;
    const nets = process.env.NETS_PASSWORD || app;
    const admin = process.env.ADMIN_PASSWORD || app;
    const want: [string, string][] = [
      ["app_lock", app ? "1" : "0"],
      ["nets_lock", nets ? "1" : "0"],
    ];
    if (app) want.push(["app_pw", await hashPw(app)]);
    if (nets) want.push(["nets_pw", await hashPw(nets)]);
    if (admin) want.push(["admin_pw", await hashPw(admin)]);
    await tx(async (t) => {
      for (const [n, v] of want) await t("insert into settings (name, value) values ($1, $2) on conflict do nothing", [n, v]);
    });
    rows = await q("select name, value from settings");
  }
  return Object.fromEntries(rows.map((r) => [r.name, r.value ?? ""]));
}

/** Settings, read once per page view (the lock checks ask for them several times). */
export const getSettings = cache(loadSettings);

export async function setSetting(name: string, value: string) {
  await tx(async (t) => {
    await t("delete from settings where name = $1", [name]);
    await t("insert into settings (name, value) values ($1, $2)", [name, value]);
  });
}

export async function lockOn(area: Area, cfg?: Record<string, string>): Promise<boolean> {
  const s = cfg ?? (await getSettings());
  if (area === "admin") return Boolean(s.admin_pw || process.env.ADMIN_PASSWORD || process.env.APP_PASSWORD);
  return s[`${area}_lock`] === "1" && Boolean(s[`${area}_pw`]);
}

export async function getSess(): Promise<Sess> {
  return fresh(await read((await cookies()).get(COOKIE)?.value));
}

export async function writeSess(s: Sess) {
  (await cookies()).set(COOKIE, await sign(s), cookieOpts);
}

/**
 * Which password an unlock was made with: part of the stored hash's random salt ("env" when only the
 * ADMIN_PASSWORD recovery setting exists). A new password has a new salt, so older unlocks stop working.
 */
export function fingerprint(area: Area, cfg: Record<string, string>): string {
  const salt = (cfg[`${area}_pw`] ?? "").split("$")[1];
  return salt ? salt.slice(0, 16) : "env";
}

/** Mark an area unlocked in this browser (for the password currently set). */
export async function grant(sess: Sess, area: Area, cfg?: Record<string, string>) {
  sess[area] = Date.now();
  sess.g = { ...sess.g, [area]: fingerprint(area, cfg ?? (await loadSettings())) };
}

export async function isUnlocked(gate: Gate): Promise<boolean> {
  return unlocked(gate, ...(await Promise.all([getSettings(), getMember()])));
}

async function unlocked(gate: Gate, cfg: Record<string, string>, m: Member | null): Promise<boolean> {
  // A signed-in, approved member with the right switch always gets in.
  if (memberCan(m, gate)) return true;
  // Accounts-only mode: nothing else counts (shared passwords are off).
  if (accountsOn(cfg)) return false;
  // Before accounts: the old shared passwords. Team is open to anyone who can open the app.
  const area: Area = gate === "team" ? "app" : gate;
  if (!(await lockOn(area, cfg))) return true;
  const s = await getSess();
  return Boolean(s[area]) && s.g?.[area] === fingerprint(area, cfg);
}

/** For pages: send the visitor to the unlock screen if this area is locked. */
export async function requireArea(gate: Gate, next: string) {
  const [cfg, m] = await Promise.all([getSettings(), getMember()]);
  if (accountsOn(cfg)) {
    if (!m) redirect((await waiting()) ? "/pending" : `/signin?next=${encodeURIComponent(next)}`);
    if (m.status !== "approved") redirect("/pending");
    if (!memberCan(m, gate)) redirect(`${homeFor(m)}?err=${encodeURIComponent("You don't have access to that page.")}`);
    return;
  }
  if (gate !== "app") await requireArea("app", next);
  if (!(await isUnlocked(gate))) {
    const area = gate === "team" ? "app" : gate;
    redirect(`/unlock?area=${area}&next=${encodeURIComponent(next)}`);
  }
}

/** For server actions: refuse the write unless the area is unlocked (hiding a button is not enough). */
export async function assertArea(gate: Gate) {
  const [cfg, m] = await Promise.all([getSettings(), getMember()]);
  if (!(await unlocked("app", cfg, m)) || !(await unlocked(gate, cfg, m))) throw new Error("Locked. Please unlock and try again.");
}

/*
 * Wrong-password limit, kept in the database so it holds across all server instances (Vercel runs
 * several, and each starts empty). Key = area + a hash of the visitor's IP. After 5 wrong tries the
 * area is closed to that visitor for 1 minute, then 2, 4, 8, up to 15 minutes; it resets after a
 * correct password or an hour without tries.
 */
export const attemptKey = (area: Area, ip: string) => `${area}:${crypto.createHash("sha256").update(ip).digest("hex").slice(0, 32)}`;

/* If the login_attempts table is missing (it couldn't be created), fall back to a per-instance memory
   count, so sign-in keeps working and guesses are still limited. */
const mem = new Map<string, { n: number; until: number; at: number }>();
const lockSecs = (n: number) => (n >= 5 && n % 5 === 0 ? Math.min(60 * 2 ** (n / 5 - 1), 900) : 0);
const wait = (secs: number) => `Too many wrong attempts. Try again in ${secs < 90 ? `${secs} seconds` : `${Math.ceil(secs / 60)} minutes`}.`;
const memFail = (key: string) => {
  const now = Date.now();
  const f = mem.get(key);
  const m = f && now - f.at < 3_600_000 ? f : { n: 0, until: 0, at: now };
  m.n += 1;
  m.at = now;
  const s = lockSecs(m.n);
  if (s) m.until = now + s * 1000;
  mem.set(key, m);
};

export async function throttle(key: string): Promise<string | null> {
  try {
    const r = await q("select ceil(extract(epoch from (locked_until - now())))::int as s from login_attempts where key = $1 and locked_until > now()", [key]);
    const secs = r[0]?.s as number | undefined;
    return secs ? wait(secs) : null;
  } catch {
    const f = mem.get(key);
    return f && f.until > Date.now() ? wait(Math.ceil((f.until - Date.now()) / 1000)) : null;
  }
}

export async function recordFail(key: string) {
  try {
    const r = await q(
      `insert into login_attempts (key, fails, updated_at) values ($1, 1, now())
       on conflict (key) do update set
         fails = case when login_attempts.updated_at < now() - interval '1 hour' then 1 else login_attempts.fails + 1 end,
         updated_at = now()
       returning fails`,
      [key],
    );
    const secs = lockSecs(Number(r[0]?.fails ?? 0));
    if (secs) await q("update login_attempts set locked_until = now() + make_interval(secs => $2) where key = $1", [key, secs]);
  } catch {
    memFail(key);
  }
}

/**
 * Count a password attempt before checking it, in one statement. Returns a "wait" message when the key is
 * locked, else null (go ahead; call clearFails when the password was right). Because the count comes first,
 * sending many guesses at the same moment gets no more tries than sending them one by one.
 */
export async function attempt(key: string): Promise<string | null> {
  const n = "(case when a.updated_at < now() - interval '1 hour' then 1 else a.fails + 1 end)";
  try {
    const r = await q(
      `insert into login_attempts as a (key, fails, updated_at) values ($1, 1, now())
       on conflict (key) do update set fails = ${n}, updated_at = now(),
         locked_until = case when ${n} % 5 = 0 then now() + make_interval(secs => least(60 * power(2, least(${n} / 5 - 1, 4)), 900)) end
       where a.locked_until is null or a.locked_until <= now()
       returning 1`,
      [key],
    );
    return r.length ? null : ((await throttle(key)) ?? wait(60));
  } catch {
    const f = mem.get(key);
    if (f && f.until > Date.now()) return wait(Math.ceil((f.until - Date.now()) / 1000));
    memFail(key);
    return null;
  }
}

export async function clearFails(key: string) {
  mem.delete(key);
  try {
    await q("delete from login_attempts where key = $1 or updated_at < now() - interval '1 day'", [key]);
  } catch {
    // table missing: nothing stored there
  }
}
