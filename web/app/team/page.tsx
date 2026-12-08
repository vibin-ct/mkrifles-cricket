import Link from "next/link";
import { createMatch, deleteMatch } from "@/app/actions";
import ConfirmSubmit from "@/components/ConfirmSubmit";
import Shell from "@/components/Shell";
import TeamPickers from "@/components/TeamPickers";
import { Chevron, Plus, Trash } from "@/components/Icons";
import { DateBlock, Empty, Pill, SectionTitle } from "@/components/ui";
import { requireArea } from "@/lib/auth";
import { getMatches } from "@/lib/data";
import { dd, mon } from "@/lib/format";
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
        {matches.map((m) => {
          const past = m.match_date < now;
          return (
            <div key={m.id} className={`glass flex items-center gap-3 py-3 pl-3.5 pr-2 ${past ? "opacity-80" : ""}`}>
              <DateBlock mon={mon(m.match_date)} day={dd(m.match_date)} muted={past} />
              <Link href={`/team/xi${qs}&m=${m.id}`} className="min-w-0 flex-1">
                <div className="truncate text-[17px] font-semibold">vs {m.opponent}</div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <Pill kind="grey">{m.home_away}</Pill>
                  <Pill kind={m.picked >= 11 ? "paid" : m.picked ? "part" : "due"}>{m.picked}/11 picked</Pill>
                </div>
              </Link>
              <form action={deleteMatch}>
                <input type="hidden" name="id" value={m.id} />
                <input type="hidden" name="t" value={tour.id} />
                <input type="hidden" name="team" value={team.id} />
                <ConfirmSubmit
                  message={`Delete the match day vs ${m.opponent}? The picked XI is deleted too.`}
                  label="Delete match day"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-club-muted transition hover:bg-club-red/10 hover:text-club-red"
                >
                  <Trash className="h-[18px] w-[18px]" />
                </ConfirmSubmit>
              </form>
              <Chevron className="h-5 w-5 text-club-muted" />
            </div>
          );
        })}
      </div>
    </Shell>
  );
}

