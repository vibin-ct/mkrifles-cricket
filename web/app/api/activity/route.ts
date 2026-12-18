import { recordProblem, recordViews } from "@/lib/activity";
import { KINDS, type Kind } from "@/lib/activityrules";
import { approved, getMember } from "@/lib/members";

export const dynamic = "force-dynamic";
const OK = () => new Response(null, { status: 204 });

/**
 * The app tells the server which screen a member opened, or that something failed on their phone.
 * Only signed-in, approved members are listened to: what is written here reaches the fixing agent, so strangers
 * must not be able to put text in it. Always answers 204, and never shows an error to the player.
 */
export async function POST(req: Request) {
  const from = req.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return OK();
  try {
    const raw = await req.text();
    if (raw.length > 12_000) return OK();
    const b = JSON.parse(raw) as Record<string, unknown>;
    const m = await getMember();
    if (!b || !approved(m)) return OK();
    // "view" (one at a time) is how copies of the app from before 18 Dec 2026 send it.
    const views = Array.isArray(b.views) ? b.views : b.view ? [b.view] : [];
    if (views.length) await recordViews(m.id, views);
    else if (KINDS.includes(b.kind as Kind))
      await recordProblem({ kind: b.kind as Kind, address: b.at, message: b.message, stack: b.stack, build: b.build, member: m.id, ua: req.headers.get("user-agent") });
  } catch (e) {
    console.error("activity not saved:", (e as Error).message);
  }
  return OK();
}
