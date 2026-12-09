import "server-only";
import crypto from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { q, tx } from "./db";
import { COOKIE, cookieOpts, fresh, read, sign, type Area, type Sess } from "./session";

/* Passwords: scrypt (N=16384, r=8, p=1, 32 bytes) with a random salt, stored as "scrypt$salt$hash".
   Same format as the Streamlit app, so both apps accept the same passwords. */
export function hashPw(pw: string, salt?: Buffer): string {
  const s = salt ?? crypto.randomBytes(16);
  const h = crypto.scryptSync(pw, s, 32, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${s.toString("hex")}$${h.toString("hex")}`;
}

export function checkPw(pw: string, stored: string | undefined): boolean {
  if (!pw || !stored) return false;
  const parts = stored.split("$");
  if (parts.length !== 3) return false;
  const a = Buffer.from(hashPw(pw, Buffer.from(parts[1], "hex")));
  const b = Buffer.from(stored);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** The ADMIN_PASSWORD (or APP_PASSWORD) setting always unlocks Admin, so the club can't get locked out. */
export function recoveryOk(pw: string): boolean {
  const r = process.env.ADMIN_PASSWORD || process.env.APP_PASSWORD;
  if (!r || !pw) return false;
  const a = Buffer.from(pw);
  const b = Buffer.from(r);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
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
    if (app) want.push(["app_pw", hashPw(app)]);
    if (nets) want.push(["nets_pw", hashPw(nets)]);
    if (admin) want.push(["admin_pw", hashPw(admin)]);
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

export async function isUnlocked(area: Area): Promise<boolean> {
  if (!(await lockOn(area))) return true;
  return Boolean((await getSess())[area]);
}

/** For pages: send the visitor to the unlock screen if this area is locked. */
export async function requireArea(area: Area, next: string) {
  if (area !== "app") await requireArea("app", next);
  if (!(await isUnlocked(area))) redirect(`/unlock?area=${area}&next=${encodeURIComponent(next)}`);
}

/** For server actions: refuse the write unless the area is unlocked (hiding a button is not enough). */
export async function assertArea(area: Area) {
  if (!(await isUnlocked("app")) || !(await isUnlocked(area))) throw new Error("Locked. Please unlock and try again.");
}

// Simple wrong-password throttle: after 5 failures in a row, wait 60 seconds.
const fails = new Map<string, { n: number; until: number }>();
export function throttle(key: string): string | null {
  const f = fails.get(key);
  if (f && Date.now() < f.until) return `Too many wrong attempts. Try again in ${Math.ceil((f.until - Date.now()) / 1000)} seconds.`;
  return null;
}
export function recordFail(key: string) {
  const f = fails.get(key) ?? { n: 0, until: 0 };
  f.n += 1;
  if (f.n >= 5) {
    f.n = 0;
    f.until = Date.now() + 60_000;
  }
  fails.set(key, f);
}
export function clearFails(key: string) {
  fails.delete(key);
}
