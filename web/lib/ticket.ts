import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { cookieOpts, secret } from "./session";

/*
 * The "request sent" ticket. Signing up gives every visitor the same screen and a cookie that looks the same,
 * whether or not the email already had an account, so nobody can use the form to find out who is a member.
 * The contents are sealed (AES-256-GCM): for a new account they hold its id, otherwise nothing. Once an admin
 * approves the account, the same ticket lets that phone straight in, so there is no extra step for the player.
 */
export const TICKET_COOKIE = "mkr_wait";
const NONE = 0;
const key = () => crypto.createHash("sha256").update(`ticket:${secret()}`).digest();

export function seal(id: number, version: number): string {
  const iv = crypto.randomBytes(12);
  const body = Buffer.alloc(8);
  body.writeUInt32LE(id, 0);
  body.writeUInt32LE(version, 4);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  return Buffer.concat([iv, c.update(body), c.final(), c.getAuthTag()]).toString("base64url");
}

/** m = 0 means "that email already had an account": nothing to open. Null when missing or tampered with. */
export function unseal(v: string | undefined): { m: number; v: number } | null {
  try {
    const b = Buffer.from(v ?? "", "base64url");
    if (b.length !== 36) return null;
    const d = crypto.createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(b.subarray(20));
    const body = Buffer.concat([d.update(b.subarray(12, 20)), d.final()]);
    return { m: body.readUInt32LE(0), v: body.readUInt32LE(4) };
  } catch {
    return null;
  }
}

export async function setTicket(member?: { id: number; session_version: number }) {
  (await cookies()).set(TICKET_COOKIE, seal(member?.id ?? NONE, member?.session_version ?? 0), { ...cookieOpts, maxAge: 180 * 24 * 60 * 60 });
}
export const readTicket = async () => unseal((await cookies()).get(TICKET_COOKIE)?.value);
export async function clearTicket() {
  const jar = await cookies();
  if (jar.has(TICKET_COOKIE)) jar.set(TICKET_COOKIE, "", { ...cookieOpts, maxAge: 0 });
}
