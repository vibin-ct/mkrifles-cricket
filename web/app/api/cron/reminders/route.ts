import { timingSafeEqual } from "node:crypto";
import { sendMatchFeeReminders } from "@/lib/reminders";

export const dynamic = "force-dynamic";

/** For a scheduler (e.g. Vercel Cron): needs "Authorization: Bearer <CRON_SECRET>". Off without CRON_SECRET. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return new Response("Not set up", { status: 503 });
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return new Response("Unauthorised", { status: 401 });
  return Response.json(await sendMatchFeeReminders());
}
