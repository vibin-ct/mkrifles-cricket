import { createMatch } from "@/app/actions";
import MatchCard from "@/components/MatchCard";
import Shell from "@/components/Shell";
import TeamPickers from "@/components/TeamPickers";
import { Plus } from "@/components/Icons";
import { Empty, SectionTitle } from "@/components/ui";
import { requireArea } from "@/lib/auth";
import { getMatches } from "@/lib/data";
import { today } from "@/lib/rules";
import { teamContext } from "@/lib/teamctx";

export default async function MatchDaysPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  await requireArea("app", "/team");
  const { teams, tours, team, tour, qs } = await teamContext(sp);
  if (!team || !tour)
    return (
      <Shell section="team" active="/team">
        <Empty>{!team ? "No teams yet." : "No active tournaments."} An admin can add them in Admin.</Empty>
      </Shell>
    );
  const matches = await getMatches(tour.id, team.id);
  const now = today();

  return (
    <Shell section="team" active="/team" qs={qs}>
      <TeamPickers tours={tours} teams={teams} tour={tour} team={team} />

      <details className="glass group p-4" open={matches.length === 0}>
        <summary className="flex cursor-pointer list-none items-center gap-2 font-bold text-club">
          <Plus className="h-[18px] w-[18px]" /> New match day
        </summary>
        <form action={createMatch} className="mt-3 flex flex-col gap-3">
          <input type="hidden" name="tournament_id" value={tour.id} />
          <input type="hidden" name="team_id" value={team.id} />
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="label" htmlFor="md">Date</label>
              <input id="md" name="match_date" type="date" required defaultValue={now} className="field" />
            </div>
            <div>
              <label className="label" htmlFor="ha">Home / Away</label>
              <select id="ha" name="home_away" className="field">
                <option>Home</option>
                <option>Away</option>
              </select>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="op">Opponent</label>
            <input id="op" name="opponent" required placeholder="e.g. Bedford CC" className="field" />
          </div>
          <div>
            <label className="label" htmlFor="ve">Venue (optional)</label>
            <input id="ve" name="venue" className="field" />
          </div>
          <button className="btn-primary">Create and pick XI</button>
        </form>
      </details>

      <SectionTitle right={`${matches.length} in ${tour.name}`}>Match days</SectionTitle>
      {matches.length === 0 && <Empty>No match days yet.</Empty>}
      <div className="stagger flex flex-col gap-3">
        {matches.map((m) => (
          <MatchCard key={m.id} m={m} tour={tour.id} team={team.id} qs={qs} past={m.match_date < now} />
        ))}
      </div>
    </Shell>
  );
}

