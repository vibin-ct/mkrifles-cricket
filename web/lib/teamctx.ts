import "server-only";
import { getTeams, getTournaments, pickTeam, type Team, type Tournament } from "./data";

/** Tournament (?t=) and team (?team=) shared by the Team screens. */
export async function teamContext(sp: Record<string, string>): Promise<{
  teams: Team[];
  tours: Tournament[];
  team?: Team;
  tour?: Tournament;
  qs: string;
}> {
  const [teams, tours] = await Promise.all([getTeams(), getTournaments(true)]);
  const team = pickTeam(teams, sp.team);
  const tour = tours.find((t) => String(t.id) === sp.t) ?? tours[0];
  const p = new URLSearchParams();
  if (tour) p.set("t", String(tour.id));
  if (team) p.set("team", String(team.id));
  return { teams, tours, team, tour, qs: `?${p.toString()}` };
}
