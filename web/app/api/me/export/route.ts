import { q } from "@/lib/db";
import { getMember } from "@/lib/members";
import { myFixtures, myPlayer, myRows } from "@/lib/me";
import { today } from "@/lib/rules";

/** "Download my data" (right of access): everything the club holds about the signed-in member, as a JSON file. */
export async function GET() {
  const m = await getMember();
  if (!m) return new Response("Please sign in.", { status: 401 });
  const p = m.player_id ? await myPlayer(m.player_id) : null;
  const [rows, fx, log] = await Promise.all([
    p ? myRows(p.id) : [],
    p ? myFixtures(p) : { upcoming: [], played: [] },
    q("select at::text as at, action from audit_log where target_id = $1 order by at", [m.id]),
  ]);
  const data = {
    exported: today(),
    account: {
      name: m.name,
      email: m.email,
      phone: m.phone,
      status: m.status,
      access: { captain: m.is_captain, nets_manager: m.is_nets, admin: m.is_admin },
      created: m.created_at,
      last_seen: m.last_seen_at,
      password: "stored only as a one-way scrambled hash, not included",
    },
    player: p && { name: p.name, team: p.team, plays_as: p.role || null },
    nets: rows.map((r) => ({ date: r.session_date, venue: r.venue, fee: r.fee, attended: r.attended, paid: r.paid, amount_paid: r.amount_paid, paid_date: r.paid_date, status: r.status })),
    matches_played: fx.played.filter((f) => f.played).map((f) => ({ date: f.match_date, opponent: f.opponent, tournament: f.tournament })),
    account_history: log,
  };
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="mk-rifles-my-data-${today()}.json"`,
      "cache-control": "no-store",
    },
  });
}
