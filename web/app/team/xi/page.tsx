import Link from "next/link";
import PickXI from "@/components/PickXI";
import QuerySelect from "@/components/QuerySelect";
import Shell from "@/components/Shell";
import TeamPickers from "@/components/TeamPickers";
import { Empty } from "@/components/ui";
import { requireArea } from "@/lib/auth";
import { q } from "@/lib/db";
import { getAppearances, getMatches, getPlayers } from "@/lib/data";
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

  const [players, apps, chosenRows] = await Promise.all([
    getPlayers(team.id),
    // Games before this match, so the counts help decide who's due a game.
    getAppearances(tour.id, team.id, { upto: m.match_date, exclude: m.id }),
    q("select player_id from match_players where match_id = $1", [m.id]),
  ]);
  const chosen = chosenRows.map((r) => r.player_id as number);
  const rows = players
    .filter((p) => p.active || chosen.includes(p.id))
    .map((p) => ({ id: p.id, name: p.name, role: p.role, played: apps.get(p.id)?.played ?? 0, last: apps.get(p.id)?.last ?? null }))
    .sort((a, b) => a.played - b.played || (a.last ?? "").localeCompare(b.last ?? "") || a.name.localeCompare(b.name));

  return (
    <Shell section="team" active="/team/xi" qs={qs}>
      <TeamPickers tours={tours} teams={teams} tour={tour} team={team} reset={["m"]} />
      <QuerySelect name="m" label="Match day" value={m.id} options={matches.map((x) => ({ value: x.id, label: `${dayLabel(x.match_date)} · vs ${x.opponent}` }))} />
      {rows.length === 0 ? <Empty>No active players in {team.name}.</Empty> : <PickXI key={m.id} mid={m.id} rows={rows} chosen={chosen} />}
    </Shell>
  );
}
