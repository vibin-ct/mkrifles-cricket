import Link from "next/link";
import Shell from "@/components/Shell";
import TeamPickers from "@/components/TeamPickers";
import AppearancesList from "@/components/AppearancesList";
import { Empty, Metric, Pill, SectionTitle } from "@/components/ui";
import { requireArea } from "@/lib/auth";
import { getAppearances, getMatches, getPlayers } from "@/lib/data";
import { today } from "@/lib/rules";
import { teamContext } from "@/lib/teamctx";

export default async function AppearancesPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  await requireArea("app", "/team/appearances");
  const { teams, tours, team, tour, qs } = await teamContext(sp);
  if (!team || !tour)
    return (
      <Shell section="team" active="/team/appearances">
        <Empty>{!team ? "No teams yet." : "No active tournaments."} An admin can add them in Admin.</Empty>
      </Shell>
    );
  const now = today();
  const [players, matches, apps] = await Promise.all([getPlayers(team.id), getMatches(tour.id, team.id), getAppearances(tour.id, team.id, { upto: now })]);
  const played = matches.filter((m) => m.match_date <= now).length;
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
  // Tapping a "Due a game" player opens Pick XI for the next fixture (or the latest one) with them ticked.
  const next = [...matches].reverse().find((m) => m.match_date >= now) ?? matches[0];

  return (
    <Shell section="team" active="/team/appearances" qs={qs}>
      <TeamPickers tours={tours} teams={teams} tour={tour} team={team} />
      <div className="stagger grid grid-cols-3 gap-2.5">
        <Metric label="Matches played" value={played} />
        <Metric label="Players used" value={rows.filter((r) => r.n > 0).length} />
        <Metric label="Due a game" value={due.length} tone={due.length ? "amber" : undefined} />
      </div>
      {due.length > 0 && (
        <section className="glass flex flex-wrap items-center gap-1.5 px-4 py-3">
          <span className="mr-1 text-[15px] font-semibold">Due a game:</span>
          {due.map((r) =>
            next ? (
              <Link key={r.id} href={`/team/xi${qs}&m=${next.id}&p=${r.id}`} aria-label={`Pick ${r.name} for vs ${next.opponent}`} className="transition active:scale-95">
                <Pill kind="part">{r.name} ›</Pill>
              </Link>
            ) : (
              <Pill key={r.id} kind="part">{r.name}</Pill>
            ),
          )}
        </section>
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
