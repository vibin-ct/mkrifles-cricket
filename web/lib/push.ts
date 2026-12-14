import "server-only";
import { q } from "./db";
import { sendPush, type PushSub, type Vapid } from "./webpush";

/** Notification keys from the server settings. Without them, notifications are simply off. */
export function vapid(): Vapid | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: process.env.VAPID_SUBJECT?.trim() || "https://mkriflescc.vercel.app" };
}

export type Notice = { title: string; body: string; url: string };

/** Send a notification to every approved member's phones. */
export async function notifyAll(n: Notice): Promise<{ sent: number; phones: number }> {
  return sendTo(`m.status = 'approved'`, [], n);
}

/** Send to the approved members linked to these players (e.g. the picked XI). */
export async function notifyPlayers(playerIds: number[], n: Notice): Promise<{ sent: number; phones: number }> {
  if (!playerIds.length) return { sent: 0, phones: 0 };
  return sendTo(`m.status = 'approved' and m.player_id = any($1::int[])`, [playerIds], n);
}

/** Send to these members (already checked by the caller). */
export async function notifyMembers(memberIds: number[], n: Notice): Promise<{ sent: number; phones: number }> {
  if (!memberIds.length) return { sent: 0, phones: 0 };
  return sendTo(`m.status = 'approved' and m.id = any($1::int[])`, [memberIds], n);
}

/** Phones that have unsubscribed (404 / 410) are forgotten. `where` is a fixed string from this file, never user input. */
async function sendTo(where: string, args: unknown[], n: Notice): Promise<{ sent: number; phones: number }> {
  const v = vapid();
  if (!v) return { sent: 0, phones: 0 };
  const subs = (await q(
    `select s.id, s.endpoint, s.p256dh, s.auth from push_subscriptions s join members m on m.id = s.member_id where ${where}`,
    args,
  )) as (PushSub & { id: number })[];
  const payload = JSON.stringify(n);
  const results = await Promise.allSettled(subs.map((s) => sendPush(s, payload, v)));
  const gone = subs.filter((_, i) => {
    const r = results[i];
    return r.status === "fulfilled" && (r.value === 404 || r.value === 410);
  });
  if (gone.length) await q("delete from push_subscriptions where id = any($1::int[])", [gone.map((s) => s.id)]);
  const sent = results.filter((r) => r.status === "fulfilled" && r.value >= 200 && r.value < 300).length;
  return { sent, phones: subs.length };
}
