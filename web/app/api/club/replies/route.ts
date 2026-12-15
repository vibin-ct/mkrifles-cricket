import { getMember } from "@/lib/members";
import { myPlayer, upcomingNets, type LiveReply } from "@/lib/me";

export const dynamic = "force-dynamic";

/**
 * The live part of My Club › Nets: reply counts for my upcoming sessions, and who is available where I've said
 * Available myself. The player comes from the signed-in account, so nobody can ask about another team.
 */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const m = await getMember();
  const p = m?.status === "approved" && m.player_id ? await myPlayer(m.player_id) : null;
  if (!p) return Response.json([], { status: 401, headers });
  const out: LiveReply[] = (await upcomingNets(p)).map(({ id, available, notAvailable, others }) => ({ id, available, notAvailable, others }));
  return Response.json(out, { headers });
}
