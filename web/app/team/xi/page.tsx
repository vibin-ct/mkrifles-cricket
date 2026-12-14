import Link from "next/link";
import { MatchActions } from "@/components/MatchCard";
import PickXI from "@/components/PickXI";
import QuerySelect from "@/components/QuerySelect";
import Shell from "@/components/Shell";
import TeamPickers from "@/components/TeamPickers";
import { Empty } from "@/components/ui";
import { requireArea } from "@/lib/auth";
import { q } from "@/lib/db";
import { allRows, getAppearances, getMatches, getPlayers } from "@/lib/data";
import { today } from "@/lib/rules";
import { dayLabel } from "@/lib/format";
import { teamContext } from "@/lib/teamctx";

export default async function PickXIPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  await requireArea("app", "/team/xi");
  const { teams, tours, team, tour, qs } = await teamContext(sp);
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
    allRows(team.id),
  ]);
  // Nets attendance this year (sessions held up to today), so captains can weigh training too.
  const yearRows = nets.filter((r) => r.session_date >= `${now.slice(0, 4)}-01-01` && r.session_date <= now);
  const held = new Set(yearRows.map((r) => r.session_id)).size;
  const came = new Map<number, number>();
  for (const r of yearRows) if (r.attended) came.set(r.player_id, (came.get(r.player_id) ?? 0) + 1);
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
