import { redirect } from "next/navigation";
import Shell from "@/components/Shell";
import { DateBlock, Empty, Pill, SectionTitle } from "@/components/ui";
import { requireArea } from "@/lib/auth";
import { dd, money, mon, plural, shortDate } from "@/lib/format";
import { getMember } from "@/lib/members";
import Link from "next/link";
import { Chevron } from "@/components/Icons";
import { myFixtures, myMatchFees, myPlayer, myRows, mySeason, type Fixture } from "@/lib/me";

/** My Club › Matches: my team's games, whether the captain has picked me, and my match numbers. */
export default async function ClubMatchesPage() {
  await requireArea("app", "/club/matches");
  const m = await getMember();
  if (!m) redirect("/me");
  if (m.status !== "approved") redirect("/pending");
  const first = m.name.split(/\s+/)[0];
  const p = m.player_id ? await myPlayer(m.player_id) : null;
  if (!p)
    return (
      <Shell section="club" eyebrow={`Hi ${first}`}>
        <Empty>You&apos;re not in a team yet. A club admin will add you.</Empty>
      </Shell>
    );
  const [{ upcoming, played }, rows, fees] = await Promise.all([myFixtures(p), myRows(p.id), myMatchFees(p)]);
  const season = await mySeason(p, rows);
  const mine = played.filter((f) => f.played);
  const picked = upcoming.filter((f) => f.selected).length;

  return (
    <Shell section="club" eyebrow={`Hi ${first}`}>
      {fees.owed.length > 0 && (
        <Link href="/club/payments" className="glass flex items-center gap-3 px-4 py-3" style={{ borderColor: "rgba(251,191,36,.45)" }}>
          <span className="flex-1">
            <span className="block text-[16px] font-bold text-[#B45309] dark:text-[#FBBF24]">
              Match fees to pay {money(fees.owed.reduce((t, r) => t + r.fee, 0))}
            </span>
            <span className="text-[13px] text-club-muted">{plural(fees.owed.length, "match", "matches")} · tap to see and mark paid</span>
          </span>
          <Chevron className="h-5 w-5 text-club-muted" />
        </Link>
      )}
      <SectionTitle right={season.year}>My matches</SectionTitle>
      <div className="grid grid-cols-2 gap-2.5">
        <Stat label="Games played" value={season.teamGames ? `${season.games} of ${season.teamGames}` : String(season.games)} />
        <Stat label="Last played" value={mine[0] ? shortDate(mine[0].match_date) : "—"} />
        <Stat label="Coming up" value={String(upcoming.length)} />
        <Stat label="Picked for" value={String(picked)} />
      </div>

      <SectionTitle right={p.team}>Coming up</SectionTitle>
      {upcoming.length ? upcoming.map((f) => <Row key={f.id} f={f} />) : <Empty>No matches coming up for {p.team}.</Empty>}
      <SectionTitle right={played.length ? String(played.length) : undefined}>Played</SectionTitle>
      {played.length ? played.map((f) => <Row key={f.id} f={f} past />) : <Empty>No matches played yet this season.</Empty>}
    </Shell>
  );
}

function Row({ f, past = false }: { f: Fixture; past?: boolean }) {
  return (
    <div className={`glass flex items-center gap-2 py-3 pl-3.5 pr-3 ${past ? "opacity-85" : ""}`}>
      <DateBlock mon={mon(f.match_date)} day={dd(f.match_date)} muted={past} />
      <div className="ml-1 min-w-0 flex-1">
        <div className="truncate text-[17px] font-semibold leading-snug">vs {f.opponent}</div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <Pill kind="grey">{f.home_away}</Pill>
          <span className="truncate text-[13px] text-club-muted">{f.tournament}</span>
        </div>
      </div>
      {past ? f.played && <Pill kind="paid">You played</Pill> : f.selected ? <Pill kind="paid">Selected ✓</Pill> : <Pill kind="grey">Not picked yet</Pill>}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="glass px-3.5 py-3">
      <div className="text-[22px] font-bold tabular-nums">{value}</div>
      <div className="text-[13px] font-semibold text-club-muted">{label}</div>
    </div>
  );
}
