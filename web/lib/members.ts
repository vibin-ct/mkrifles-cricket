import "server-only";
import crypto from "node:crypto";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { q } from "./db";
import { clearTicket, readTicket } from "./ticket";
import { MEMBER_COOKIE, memberCookieOpts, readData, signData, type MemberToken } from "./session";

/*
 * Personal accounts. Everyone has their own email + password; new accounts wait for an admin.
 * Roles are on/off switches: captain (Team), nets (Nets), admin (everything).
 * While the club moves across, the old shared Nets/Admin passwords still work ("accounts" setting off).
 * Once an admin turns accounts on, only signed-in, approved members get in.
 */

export type Member = {
  id: number;
  email: string;
  name: string;
  phone: string;
  status: "pending" | "approved" | "rejected";
  is_captain: boolean;
  is_nets: boolean;
  is_admin: boolean;
  player_id: number | null;
  player: string | null;
  team_id: number | null;
  team: string | null;
  plays_as: string | null;
  created_at: string;
  last_seen_at: string | null;
};
export type Role = "captain" | "nets" | "admin";

export const PW_MIN = 8;
export const PW_MAX = 200;
/** How recently an admin must have typed their password before changing roles or removing members. */
export const CONFIRM_MS = 15 * 60 * 1000;
/** Reset links work once and expire after a day. */
export const RESET_HOURS = 24;

export const normEmail = (v: unknown) => String(v ?? "").trim().toLowerCase();

/** Key for the wrong-password limit (the value itself is only stored as a hash). */
export const limitKey = (kind: string, value: string) => `${kind}:${crypto.createHash("sha256").update(value).digest("hex").slice(0, 32)}`;

export async function visitorIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",")[0] || "local").trim().slice(0, 64);
}

const COLS = `m.id, m.email, m.name, m.phone, m.status, m.is_captain, m.is_nets, m.is_admin, m.player_id,
  p.name as player, p.team_id, t.name as team, p.role as plays_as, m.created_at::text as created_at, m.last_seen_at::text as last_seen_at, m.session_version`;

/** The cookie's contents, if it is genuine. */
export async function memberToken(): Promise<MemberToken | null> {
  const t = await readData((await cookies()).get(MEMBER_COOKIE)?.value);
  return typeof t.m === "number" && typeof t.v === "number" ? (t as MemberToken) : null;
}

/** The signed-in member (any status), read once per page view. Null when signed out or the cookie is stale. */
export const getMember = cache(async (): Promise<Member | null> => {
  const signedIn = await memberToken();
  const t = signedIn ?? (await readTicket());
  if (!t?.m) return null;
  const r = await q(`select ${COLS} from members m left join players p on p.id = m.player_id left join teams t on t.id = p.team_id where m.id = $1`, [t.m]);
  const m = r[0];
  if (!m || m.session_version !== t.v) return null;
  if (!signedIn && m.status !== "approved") return null; // a sign-up ticket opens nothing until an admin approves
  // "Last seen", written at most once an hour so page views don't each cost a write.
  if (!m.last_seen_at || Date.now() - Date.parse(m.last_seen_at) > 3_600_000)
    await q("update members set last_seen_at = now() where id = $1", [m.id]).catch(() => {});
  return m as Member;
});

export const approved = (m: Member | null): m is Member => m?.status === "approved";

/** Someone who has signed up on this phone and isn't in yet: "waiting", "rejected", or null when there's no ticket. */
export async function waiting(): Promise<"waiting" | "rejected" | null> {
  const t = await readTicket();
  if (!t) return null;
  const m = (await q("select status, session_version from members where id = $1", [t.m]))[0];
  if (!t.m) return "waiting"; // the email already had an account: look exactly like everyone else
  if (!m || m.session_version !== t.v) return null;
  return m.status === "rejected" ? "rejected" : "waiting";
}

/** What a member may open. Everyone approved has their own area; the rest depends on their switches. */
export function memberCan(m: Member | null, area: "app" | "team" | "nets" | "admin"): boolean {
  if (!approved(m)) return false;
  if (area === "app") return true;
  if (m.is_admin) return true;
  return area === "team" ? m.is_captain : area === "nets" ? m.is_nets : false;
}

/** Where a member lands after signing in. */
export function homeFor(m: Member | null): string {
  if (!m) return "/signin";
  if (m.status !== "approved") return "/pending";
  return "/club"; // everyone's home, committee included (their Nets/Team/Admin tabs sit next to it)
}

/** Write the sign-in cookie. confirmed = they just typed their password (needed for sensitive admin actions). */
export async function setMemberCookie(id: number, version: number, confirmed: boolean, keepConfirm?: number) {
  const tok: MemberToken = { m: id, v: version };
  if (confirmed) tok.x = Date.now();
  else if (keepConfirm) tok.x = keepConfirm;
  (await cookies()).set(MEMBER_COOKIE, await signData(tok), memberCookieOpts);
  await clearTicket();
}

export async function clearMemberCookie() {
  (await cookies()).set(MEMBER_COOKIE, "", { ...memberCookieOpts, maxAge: 0 });
  await clearTicket();
}

/** Has this member typed their password in the last 15 minutes? */
export async function recentlyConfirmed(): Promise<boolean> {
  const t = await memberToken();
  return Boolean(t?.x && Date.now() - t.x < CONFIRM_MS && t.x <= Date.now() + 60_000);
}

export async function audit(actor: number | null, action: string, target: number | null, detail = "") {
  await q("insert into audit_log (actor_id, action, target_id, detail) values ($1, $2, $3, $4)", [actor, action, target, detail.slice(0, 200)]);
}

/** Make a one-time reset link for a member. Only its hash is stored. */
export async function newResetLink(memberId: number, actor: number | null): Promise<string> {
  const token = crypto.randomBytes(32).toString("base64url");
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  await q("delete from reset_tokens where member_id = $1 or expires_at < now()", [memberId]);
  await q(`insert into reset_tokens (token_hash, member_id, expires_at, created_by) values ($1, $2, now() + make_interval(hours => $3), $4)`, [
    hash,
    memberId,
    RESET_HOURS,
    actor,
  ]);
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "localhost";
  const proto = h.get("x-forwarded-proto") || (/^(localhost|127\.)/.test(host) ? "http" : "https");
  return `${proto}://${host}/reset/${token}`;
}

/** The member a reset link belongs to, if the link is genuine, unused and not expired. */
export async function resetTarget(token: string): Promise<{ id: number; email: string; name: string } | null> {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  const r = await q(
    `select m.id, m.email, m.name from reset_tokens t join members m on m.id = t.member_id
     where t.token_hash = $1 and t.used_at is null and t.expires_at > now()`,
    [hash],
  );
  return (r[0] as { id: number; email: string; name: string } | undefined) ?? null;
}

export const tokenHash = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

/** Is there at least one approved admin account? (Until there is, the first-admin set-up page is open.) */
export async function hasAdminMember(): Promise<boolean> {
  return (await q("select 1 from members where status = 'approved' and is_admin limit 1")).length > 0;
}

/** Accounts-only mode: the shared passwords are switched off and everyone signs in as themselves. */
export const accountsOn = (cfg: Record<string, string>) => cfg.accounts === "on";
