import QuerySelect from "./QuerySelect";
import type { Team, Tournament } from "@/lib/data";

export default function TeamPickers({ tours, teams, tour, team, reset = [] }: { tours: Tournament[]; teams: Team[]; tour: Tournament; team: Team; reset?: string[] }) {
  return (
    <div className={`grid gap-2.5 ${teams.length > 1 ? "grid-cols-2" : ""}`}>
      <QuerySelect name="t" label="Tournament" value={tour.id} reset={reset} options={tours.map((t) => ({ value: t.id, label: t.season ? `${t.name} · ${t.season}` : t.name }))} />
      {teams.length > 1 && <QuerySelect name="team" label="Team" value={team.id} reset={reset} options={teams.map((t) => ({ value: t.id, label: t.name }))} />}
    </div>
  );
}
