import Link from "next/link";
import MatchPayEditor from "@/components/MatchPayEditor";
import QuerySelect from "@/components/QuerySelect";
import Shell from "@/components/Shell";
import TeamPickers from "@/components/TeamPickers";
import { Chevron } from "@/components/Icons";
import { Empty, Pill } from "@/components/ui";
import { requireArea } from "@/lib/auth";
import { q } from "@/lib/db";
import { getMatches } from "@/lib/data";
import { dayLabel, money } from "@/lib/format";
import { today } from "@/lib/rules";
import { teamContext } from "@/lib/teamctx";

/** Team › Payments: who has paid the match fee. Players' own "I've paid" shows here already ticked. */
export default async function MatchPaymentsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const [{ teams, tours, team, tour, qs }] = await Promise.all([teamContext(sp), requireArea("team", "/team/payments")]);
  if (!team || !tour)
    return (
      <Shell section="team" active="/team/payments">
        <Empty>{!team ? "No teams yet." : "No active tournaments."} An admin can add them in Admin.</Empty>
      </Shell>
    );
  const now = today();
  const matches = await getMatches(tour.id, team.id);
  // Default: the latest match that has been played (or is today).
  const m = matches.find((x) => String(x.id) === sp.m) ?? matches.find((x) => x.match_date <= now) ?? matches[0];
  if (!m)
    return (
      <Shell section="team" active="/team/payments" qs={qs}>
        <TeamPickers tours={tours} teams={teams} tour={tour} team={team} reset={["m"]} />
        <Empty>
          No match days yet. <Link href={`/team${qs}`} className="font-semibold text-club underline">Create one</Link>.
        </Empty>
      </Shell>
    );
  const rows = (await q(
    `select mp.id, p.name, coalesce(mp.paid, false) as paid, mp.paid_by
     from match_players mp join players p on p.id = mp.player_id where mp.match_id = $1 order by p.name`,
    [m.id],
  )) as { id: number; name: string; paid: boolean; paid_by: string | null }[];

  return (
    <Shell section="team" active="/team/payments" qs={qs}>
      <TeamPickers tours={tours} teams={teams} tour={tour} team={team} reset={["m"]} />
      <QuerySelect
        name="m"
        label="Match day"
        value={m.id}
        options={matches.map((x) => ({ value: x.id, label: `${dayLabel(x.match_date)} · vs ${x.opponent}${x.fee ? "" : " · no fee"}` }))}
      />
      <section className="glass flex flex-wrap items-center gap-2 px-4 py-3 text-[14px] text-club-muted">
        {m.fee ? (
          <span>
            Match fee <strong className="text-club">{money(m.fee)}</strong> per player
          </span>
        ) : (
          <span>
            No match fee set.{" "}
            <Link href={`/team/xi${qs}&m=${m.id}`} className="font-semibold text-club underline underline-offset-2">
              Edit the match
            </Link>{" "}
            to add one.
          </span>
        )}
        {m.match_date > now && <Pill kind="teal">Upcoming · players see it from match day</Pill>}
      </section>
      {!m.fee ? null : rows.length === 0 ? (
        <Empty>
          <p>Nobody picked yet.</p>
          <Link
            href={`/team/xi${qs}&m=${m.id}`}
            className="mt-3 inline-flex h-11 items-center gap-1 rounded-full bg-club/15 pl-5 pr-3.5 text-[16px] font-semibold text-club transition active:scale-95"
          >
            Pick the XI <Chevron className="h-4 w-4" />
          </Link>
        </Empty>
      ) : (
        <MatchPayEditor key={m.id} mid={m.id} fee={m.fee} rows={rows} />
      )}
    </Shell>
  );
}
