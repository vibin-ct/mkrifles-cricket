import { redirect } from "next/navigation";
import Shell from "@/components/Shell";
import { DateBlock, Empty, Pill, SectionTitle } from "@/components/ui";
import { requireArea } from "@/lib/auth";
import { dd, mon } from "@/lib/format";
import { getMember } from "@/lib/members";
import { myFixtures, myPlayer, type Fixture } from "@/lib/me";

/**
 * My team's fixtures. Coming-up games never show who is picked: captains can't publish an XI yet,
 * so selections stay private until then. Played games show whether I played.
 */
export default async function FixturesPage() {
  await requireArea("app", "/fixtures");
  const m = await getMember();
  if (!m) redirect("/me");
  if (m.status !== "approved") redirect("/pending");
  const p = m.player_id ? await myPlayer(m.player_id) : null;
  if (!p)
    return (
      <Shell section="fixtures">
        <Empty>YouYour account isn&apos;t linked to a player yet, so we don&apos;t know your team. A club admin will link it.apos;re not in a team yet. A club admin will add you.</Empty>
      </Shell>
    );
  const { upcoming, played } = await myFixtures(p);
  return (
    <Shell section="fixtures" eyebrow={p.team}>
      <SectionTitle right={upcoming.length ? String(upcoming.length) : undefined}>Coming up</SectionTitle>
      {upcoming.length ? upcoming.map((f) => <Row key={f.id} f={f} />) : <Empty>No matches coming up.</Empty>}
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
      {past && f.played && <Pill kind="paid">You played</Pill>}
    </div>
  );
}
