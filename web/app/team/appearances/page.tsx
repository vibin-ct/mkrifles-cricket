import DueList from "@/components/DueList";
import Shell from "@/components/Shell";
import TeamPickers from "@/components/TeamPickers";
import AppearancesList from "@/components/AppearancesList";
import { Empty, Metric, SectionTitle } from "@/components/ui";
import { requireArea } from "@/lib/auth";
import { getAppearances, getMatches, getPlayers } from "@/lib/data";
import { today } from "@/lib/rules";
import { teamContext } from "@/lib/teamctx";

export default async function AppearancesPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const [{ teams, tours, team, tour, qs }] = await Promise.all([teamContext(sp), requireArea("team", "/team/appearances")]);
  if (!team || !tour)
    return (
      <Shell section="team" active="/team/appearances">
        <Empty>{!team ? "No teams yet." : "No active tournaments."} An admin can add them in Admin.</Empty>
      </Shell>
    );
  const now = today();
  const [players, matches, apps] = await Promise.all([getPlayers(team.id), getMatches(tour.id, team.id), getAppearances(tour.id, team.id, { upto: now })]);
  // Matches with nobody picked are left out: they would lower everyone's share of games.
  const played = matches.filter((m) => m.match_date <= now && m.picked > 0).length;
  const rows = players
    .filter((p) => p.active || apps.has(p.id))
    .map((p) => {
      const a = apps.get(p.id);
      const n = a?.played ?? 0;
      return { ...p, n, last: a?.last ?? null, pct: played ? Math.round((100 * n) / played) : 0 };
    })
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  const avg = rows.length ? rows.reduce((s, r) => s + r.n, 0) / rows.length : 0;
  // "Due a game": active players well below the average number of games.
  const due = rows.filter((r) => r.active && played > 0 && r.n < Math.max(1, avg * 0.6));

  return (
    <Shell section="team" active="/team/appearances" qs={qs}>
      <TeamPickers tours={tours} teams={teams} tour={tour} team={team} />
      <div className="stagger grid grid-cols-3 gap-2.5">
        <Metric label="Matches played" value={played} />
        <Metric label="Players used" value={rows.filter((r) => r.n > 0).length} />
        <Metric label="Due a game" value={due.length} tone={due.length ? "amber" : undefined} />
      </div>
      <p className="-mt-1.5 px-1 text-[13px] text-club-muted">
        Counts matches up to today with an XI picked. Upcoming matches aren&apos;t included.
      </p>
      {due.length > 0 && (
        <DueList people={due.map((r) => ({ id: r.id, name: r.name }))} />
      )}
      <SectionTitle right={`Out of ${played} played`}>Games per player</SectionTitle>
      {rows.length === 0 ? (
        <Empty>No players in {team.name} yet.</Empty>
      ) : (
        <AppearancesList
          key={`${tour.id}-${team.id}-${played}`} // new tournament/team: start again at "All players"
          played={played}
          rows={rows.map((r) => ({
            id: r.id,
            name: r.name,
            role: r.role,
            n: r.n,
            last: r.last,
            pct: r.pct,
            // Fairness buckets: Underplayed = due a game; Regulars = played 80%+ of matches; the rest Balanced.
            bucket: due.includes(r) ? "under" : played > 0 && r.n >= Math.ceil(played * 0.8) ? "regular" : "balanced",
          }))}
        />
      )}
    </Shell>
  );
}
