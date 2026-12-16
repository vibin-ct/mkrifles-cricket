import Link from "next/link";
import { MatchActions } from "@/components/MatchCard";
import PickXI from "@/components/PickXI";
import QuerySelect from "@/components/QuerySelect";
import Shell from "@/components/Shell";
import TeamPickers from "@/components/TeamPickers";
import { Empty } from "@/components/ui";
import { requireArea } from "@/lib/auth";
import { q } from "@/lib/db";
import { getAppearances, getMatches, getPlayers } from "@/lib/data";
import { today } from "@/lib/rules";
import { dayLabel } from "@/lib/format";
import { teamContext } from "@/lib/teamctx";

export default async function PickXIPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const [{ teams, tours, team, tour, qs }] = await Promise.all([teamContext(sp), requireArea("team", "/team/xi")]);
  if (!team || !tour)
    return (
      <Shell section="team" active="/team/xi">
        <Empty>{!team ? "No teams yet." : "No active tournaments."} An admin can add them in Admin.</Empty>
      </Shell>
    );
  const matches = await getMatches(tour.id, team.id);
  const m = matches.find((x) => String(x.id) === sp.m) ?? matches[0];
  if (!m)
    return (
      <Shell section="team" active="/team/xi" qs={qs}>
        <TeamPickers tours={tours} teams={teams} tour={tour} team={team} reset={["m"]} />
        <Empty>
          No match days yet. <Link href={`/team${qs}`} className="font-semibold text-club underline">Create one</Link>.
        </Empty>
      </Shell>
    );

  const now = today();
  const [players, apps, chosenRows, nets] = await Promise.all([
    getPlayers(team.id),
    // Games before this match, so the counts help decide who's due a game.
    getAppearances(tour.id, team.id, { upto: m.match_date, exclude: m.id }),
    q("select player_id from match_players where match_id = $1", [m.id]),
    // Nets attendance this year (sessions held up to today), so captains can weigh training too.
    // Counted by the database: one small row per player instead of every attendance row.
    q(
      `with r as (select sp.session_id, sp.player_id, coalesce(sp.attended, false) as attended
                  from session_players sp join sessions s on s.id = sp.session_id
                  where s.team_id = $1 and s.session_date >= $2::date and s.session_date <= $3::date)
       select player_id, (count(*) filter (where attended))::int as came, (select count(distinct session_id) from r)::int as held
       from r group by player_id`,
      [team.id, `${now.slice(0, 4)}-01-01`, now],
    ),
  ]);
  const held = (nets[0]?.held as number | undefined) ?? 0;
  const came = new Map<number, number>(nets.map((r) => [r.player_id as number, r.came as number]));
  const chosen = chosenRows.map((r) => r.player_id as number);
  const rows = players
    .filter((p) => p.active || chosen.includes(p.id))
    .map((p) => ({
      id: p.id,
      name: p.name,
      role: p.role,
      played: apps.get(p.id)?.played ?? 0,
      last: apps.get(p.id)?.last ?? null,
      nets: held ? Math.round((100 * (came.get(p.id) ?? 0)) / held) : null,
    }))
    .sort((a, b) => a.played - b.played || (a.last ?? "").localeCompare(b.last ?? "") || a.name.localeCompare(b.name));

  return (
    <Shell section="team" active="/team/xi" qs={qs}>
      <TeamPickers tours={tours} teams={teams} tour={tour} team={team} reset={["m"]} />
      <QuerySelect name="m" label="Match day" value={m.id} options={matches.map((x) => ({ value: x.id, label: `${dayLabel(x.match_date)} · vs ${x.opponent}` }))} reset={["p"]} />
      <MatchActions key={`ma-${m.id}`} m={m} tour={tour.id} team={team.id} back={`/team/xi${qs}&m=${m.id}`} />
      {rows.length === 0 ? (
        <Empty>No active players in {team.name}.</Empty>
      ) : (
        <PickXI key={`${m.id}-${sp.p ?? ""}`} mid={m.id} rows={rows} chosen={chosen} focus={Number(sp.p) || undefined} />
      )}
    </Shell>
  );
}
