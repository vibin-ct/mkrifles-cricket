import { after } from "next/server";
import { remindersIfDue } from "@/lib/reminders";
import Link from "next/link";
import { redirect } from "next/navigation";
import { replyNets } from "@/app/actions";
import LiveReplies, { ReplyCount, WhoIsIn } from "@/components/LiveReplies";
import Shell from "@/components/Shell";
import { Chevron } from "@/components/Icons";
import { Empty, Pill, SectionTitle } from "@/components/ui";
import { requireArea } from "@/lib/auth";
import { dayLabel, money, plural, shortDate, untilLabel } from "@/lib/format";
import { getMember } from "@/lib/members";
import { today } from "@/lib/rules";
import { myRows, mySeason, playerOf, recentNets, seasonGames, toPay, upcomingNets, type Recent, type Upcoming } from "@/lib/me";

/** My Club › Nets: the next session glows; later ones are one line each, past ones are folded away. Only my own data. */
export default async function ClubNetsPage() {
  await requireArea("app", "/club");
  after(() => remindersIfDue().catch(() => {})); // daily match-fee reminders, after the page is sent
  const m = await getMember();
  if (!m) redirect("/me"); // shared-password visitors: Me explains how to get an account
  if (m.status !== "approved") redirect("/pending");
  const first = m.name.split(/\s+/)[0];
  const p = playerOf(m);
  if (!p)
    return (
      <Shell section="club" eyebrow={`Hi ${first}`}>
        <Empty>You&apos;re not in a team yet. A club admin will add you, then your nets, matches and payments show here.</Empty>
      </Shell>
    );

  const [rows, upcoming, pay, recent, games] = await Promise.all([myRows(p.id), upcomingNets(p), toPay(p), recentNets(p), seasonGames(p)]);
  const season = mySeason(rows, games);
  const owed = pay.reduce((t, r) => t + r.owed, 0);
  const [next, ...later] = upcoming;

  return (
    <Shell section="club" eyebrow={`Hi ${first}`}>
      <LiveReplies start={upcoming.map(({ id, available, notAvailable, others }) => ({ id, available, notAvailable, others }))}>
        {next ? <NextSession u={next} me={p.name} now={today()} /> : <Empty>No nets sessions booked yet. You&apos;ll get a notification when one is.</Empty>}

        {pay.length > 0 && (
          <Link href="/club/payments" className="glass pay-due flex items-center gap-2 px-4 py-3.5">
            <span className="text-[17px] font-bold">To pay {money(owed)}</span>
            <span className="flex-1 text-[14px] font-medium">· {plural(pay.length, "session")}</span>
            <Chevron className="h-5 w-5" />
          </Link>
        )}

        {later.length > 0 && (
          <>
            <SectionTitle right="Tap to reply">Later</SectionTitle>
            <div className="glass overflow-hidden">
              {later.map((u) => (
                <LaterRow key={u.id} u={u} me={p.name} />
              ))}
            </div>
          </>
        )}
      </LiveReplies>

      <SectionTitle right={season.year}>My nets</SectionTitle>
      {/* No running total of what's been paid: late in the season it would only put players off. */}
      <div className="glass grid grid-cols-3 divide-x divide-club/10 py-3 text-center">
        <Stat label="Attended" value={String(season.attended)} />
        <Stat label="Attendance" value={season.pct == null ? "—" : `${season.pct}%`} />
        <Stat label="Owed now" value={money(owed)} />
      </div>

      {recent.length > 0 && (
        <details className="group glass overflow-hidden">
          <summary className="flex min-h-[48px] cursor-pointer list-none items-center px-4 text-[15px] font-semibold text-club-muted [&::-webkit-details-marker]:hidden">
            <span className="flex-1">Past sessions</span>
            <Chevron className="h-5 w-5 transition-transform group-open:rotate-90" />
          </summary>
          <div className="opacity-70">
            {recent.map((r) => (
              <Past key={r.id} r={r} />
            ))}
          </div>
        </details>
      )}
    </Shell>
  );
}

function MyReply({ u }: { u: Upcoming }) {
  if (u.paid) return <Pill kind="paid">Paid ✓</Pill>;
  if (u.reply === "in") return <Pill kind="paid">You&apos;re in</Pill>;
  if (u.reply === "out") return <Pill kind="grey">Not coming</Pill>;
  return <Pill kind="due">Reply</Pill>;
}

/** Available / Not available, and who's coming once I've said Available (before that, just the numbers). */
function Reply({ u, me }: { u: Upcoming; me: string }) {
  return (
    <>
      {u.reply !== "in" && <ReplyCount id={u.id} />}
      {!u.paid && (
        <div className="grid grid-cols-2 gap-2">
          <ReplyButton id={u.id} reply="in" on={u.reply === "in"} label="Available" />
          <ReplyButton id={u.id} reply="out" on={u.reply === "out"} label="Not available" />
        </div>
      )}
      {u.reply === "in" && <WhoIsIn id={u.id} me={me} />}
    </>
  );
}

/** The next session: the one thing that stands out on this screen. */
function NextSession({ u, me, now }: { u: Upcoming; me: string; now: string }) {
  return (
    <section className="glass next-up flex flex-col gap-3 p-4" aria-label="Next session">
      <span className="edge edge-glow" aria-hidden><span className="edge-ring"><i className="edge-light" /></span></span>
      <span className="edge" aria-hidden><span className="edge-ring"><i className="edge-light" /></span></span>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[14px] font-bold text-club">Next session · {untilLabel(u.session_date, now)}</h2>
        <MyReply u={u} />
      </div>
      <div>
        <div className="text-[24px] font-bold leading-tight text-club-head">{dayLabel(u.session_date)}</div>
        <div className="mt-1 text-[15px] text-club-ink2">
          {u.venue || "Nets"} · {money(u.fee)} · {u.team}
        </div>
      </div>
      <Reply u={u} me={me} />
    </section>
  );
}

/** A session after the next one: a single line, which opens to reply. */
function LaterRow({ u, me }: { u: Upcoming; me: string }) {
  return (
    <details className="group border-t border-club/10 first:border-t-0">
      <summary className="flex min-h-[60px] cursor-pointer list-none items-center gap-2 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-semibold">{dayLabel(u.session_date)}</span>
          <span className="block truncate text-[14px] text-club-muted">
            {u.venue || "Nets"} · {money(u.fee)}
          </span>
        </span>
        <MyReply u={u} />
        <Chevron className="h-5 w-5 shrink-0 text-club-muted transition-transform group-open:rotate-90" />
      </summary>
      <div className="flex flex-col gap-3 px-4 pb-4">
        <Reply u={u} me={me} />
      </div>
    </details>
  );
}

function ReplyButton({ id, reply, on, label }: { id: number; reply: "in" | "out"; on: boolean; label: string }) {
  return (
    <form action={replyNets}>
      <input type="hidden" name="session" value={id} />
      <input type="hidden" name="reply" value={reply} />
      <button className={`${on ? "btn-primary" : "btn-ghost"} w-full`} aria-pressed={on}>
        {on ? `✓ ${label}` : label}
      </button>
    </form>
  );
}

/** A session that has happened: greyed out, no buttons. */
function Past({ r }: { r: Recent }) {
  return (
    <div className="flex items-center gap-3 border-t border-club/10 px-4 py-3 first:border-t-0">
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-semibold">
          {shortDate(r.session_date)} · {r.venue || "Nets"}
        </div>
        <div className="text-[13px] text-club-muted">{money(r.fee)}</div>
      </div>
      <Pill kind="grey">{r.state === "paid" ? "Went · paid" : r.state === "owes" ? "Went · see Payments" : r.state === "free" ? "Went" : "Didn't go"}</Pill>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-2">
      <div className="text-[20px] font-bold tabular-nums">{value}</div>
      <div className="text-[13px] font-semibold text-club-muted">{label}</div>
    </div>
  );
}
