import Link from "next/link";
import { redirect } from "next/navigation";
import Shell from "@/components/Shell";
import { Chevron } from "@/components/Icons";
import { Empty, Pill, SectionTitle } from "@/components/ui";
import { requireArea } from "@/lib/auth";
import { dayLabel, money, plural, shortDate } from "@/lib/format";
import { getMember } from "@/lib/members";
import { myFixtures, myPlayer, myRows, mySeason, nextNets, owing } from "@/lib/me";
import { PAID, PART, PENDING } from "@/lib/rules";

/** My Club: the signed-in player's own home. Only their own numbers, never anyone else's payments or contacts. */
export default async function ClubPage() {
  await requireArea("app", "/club");
  const m = await getMember();
  if (!m) redirect("/me"); // shared-password visitors: Me explains how to get an account
  if (m.status !== "approved") redirect("/pending");
  const first = m.name.split(/\s+/)[0];

  const p = m.player_id ? await myPlayer(m.player_id) : null;
  if (!p)
    return (
      <Shell section="club" eyebrow={`Hi ${first}`}>
        <Empty>
          YouYour account isn&apos;t linked to a player yet. A club admin will link it, then your nets, matches and payments show here.apos;re not in a team yet. A club admin will add you, then your nets, matches and payments show here.
        </Empty>
        <QuickLinks />
      </Shell>
    );

  const [rows, nets, fx] = await Promise.all([myRows(p.id), nextNets(p), myFixtures(p)]);
  const season = await mySeason(p, rows);
  const due = owing(rows);
  const total = due.reduce((t, r) => t + r.outstanding, 0);
  const next = fx.upcoming[0];
  const recent = rows.filter((r) => r.attended).slice(0, 5);

  return (
    <Shell section="club" eyebrow={`Hi ${first}`}>
      {/* Next nets */}
      <section className="glass flex flex-col gap-1.5 p-4">
        <div className="flex items-center justify-between">
          <Pill kind="teal">Next nets</Pill>
          {nets && <span className="text-[14px] text-club-muted">{dayLabel(nets.session_date)}</span>}
        </div>
        {nets ? (
          <>
            <div className="mt-1 text-[17px] font-semibold">
              {nets.venue || "Nets"} · {money(nets.fee)}
            </div>
            <div className="text-[14px] text-club-muted">
              {nets.onList ? "You're on the list" : "You're not on the list yet"} · {plural(nets.listed, "player")} so far
            </div>
          </>
        ) : (
          <div className="mt-1 text-[15px] text-club-muted">No nets session booked yet for {p.team}.</div>
        )}
      </section>

      {/* Next match (read only for now) */}
      <section className="glass flex flex-col gap-1.5 p-4">
        <div className="flex items-center justify-between">
          <Pill kind="grey">Next match</Pill>
          {next && <span className="text-[14px] text-club-muted">{dayLabel(next.match_date)}</span>}
        </div>
        {next ? (
          <>
            <div className="mt-1 text-[17px] font-semibold">
              vs {next.opponent} · {next.home_away}
            </div>
            <div className="text-[14px] text-club-muted">
              {next.tournament}
              {next.venue && ` · ${next.venue}`}
            </div>
          </>
        ) : (
          <div className="mt-1 text-[15px] text-club-muted">No matches coming up for {p.team}.</div>
        )}
      </section>

      {/* What I owe */}
      {due.length > 0 ? (
        <section className="glass flex flex-col p-4" style={{ borderColor: "rgba(251,191,36,.35)" }}>
          <div className="flex items-center justify-between">
            <div className="text-[19px] font-bold text-[#B45309] dark:text-[#FBBF24]">You owe {money(total)}</div>
            <span className="text-[13px] text-club-muted">{plural(due.length, "session")}</span>
          </div>
          {due.map((r) => (
            <div key={r.id} className="flex items-center justify-between border-t border-club/10 py-2.5 first-of-type:mt-2">
              <span className="text-[15px]">
                {shortDate(r.session_date)} · {r.venue || "Nets"}
              </span>
              <span className="text-[15px] font-semibold tabular-nums">{money(r.outstanding)}</span>
            </div>
          ))}
          <p className="mt-1 text-[13px] text-club-muted">Pay the nets manager as usual. They&apos;ll mark it paid.</p>
        </section>
      ) : (
        <section className="glass flex items-center justify-between p-4">
          <span className="text-[16px] font-semibold">Nothing to pay</span>
          <Pill kind="paid">All paid ✓</Pill>
        </section>
      )}

      {/* My season */}
      <SectionTitle right={season.year}>My season</SectionTitle>
      <div className="grid grid-cols-2 gap-2.5">
        <Stat label="Nets attendance" value={season.pct == null ? "—" : `${season.pct}%`} />
        <Stat label="Games played" value={season.teamGames ? `${season.games} of ${season.teamGames}` : `${season.games}`} />
        <Stat label="Nets sessions" value={String(season.attended)} />
        <Stat label="Paid this year" value={money(season.paid)} />
      </div>

      <SectionTitle right={recent.length ? `last ${recent.length}` : undefined}>My payments</SectionTitle>
      {recent.length ? (
        <section className="glass overflow-hidden">
          {recent.map((r) => (
            <div key={r.id} className="flex items-center gap-3 border-t border-club/10 px-4 py-3 first:border-t-0">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-semibold">
                  {shortDate(r.session_date)} · {r.venue || "Nets"}
                </div>
                <div className="text-[13px] text-club-muted">{money(r.expected)}</div>
              </div>
              <Pill kind={r.status === PAID ? "paid" : r.status === PENDING || r.status === PART ? "due" : "grey"}>
                {r.status === PAID ? "Paid" : r.status === PENDING || r.status === PART ? `Owes ${money(r.outstanding)}` : r.status}
              </Pill>
            </div>
          ))}
        </section>
      ) : (
        <Empty>No nets sessions yet.</Empty>
      )}
      <QuickLinks />
    </Shell>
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

/** Fixtures and Me are always reachable from here, even when the tab bar is full of committee tabs. */
function QuickLinks() {
  return (
    <section className="glass overflow-hidden">
      {[
        { href: "/fixtures", label: "Fixtures" },
        { href: "/me", label: "Me · profile and privacy" },
      ].map((l) => (
        <Link key={l.href} href={l.href} className="flex items-center justify-between border-t border-club/10 px-4 py-3.5 text-[16px] font-semibold first:border-t-0">
          {l.label}
          <Chevron className="h-5 w-5 text-club-muted" />
        </Link>
      ))}
    </section>
  );
}
