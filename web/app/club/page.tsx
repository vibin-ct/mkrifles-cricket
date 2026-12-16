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
import { dayLabel, money, plural, shortDate } from "@/lib/format";
import { getMember } from "@/lib/members";
import { myPlayer, myRows, mySeason, recentNets, toPay, upcomingNets, type Recent, type Upcoming } from "@/lib/me";

/** My Club › Nets: the next session stands out, later ones below, past ones greyed out (nothing to do). Only my own data. */
export default async function ClubNetsPage() {
  await requireArea("app", "/club");
  after(() => remindersIfDue().catch(() => {})); // daily match-fee reminders, after the page is sent
  const m = await getMember();
  if (!m) redirect("/me"); // shared-password visitors: Me explains how to get an account
  if (m.status !== "approved") redirect("/pending");
  const first = m.name.split(/\s+/)[0];
  const p = m.player_id ? await myPlayer(m.player_id) : null;
  if (!p)
    return (
      <Shell section="club" eyebrow={`Hi ${first}`}>
        <Empty>You&apos;re not in a team yet. A club admin will add you, then your nets, matches and payments show here.</Empty>
      </Shell>
    );

  const [rows, upcoming, pay, recent] = await Promise.all([myRows(p.id), upcomingNets(p), toPay(p), recentNets(p)]);
  const season = await mySeason(p, rows);
  const owed = pay.reduce((t, r) => t + r.owed, 0);
  const [next, ...later] = upcoming;

  return (
    <Shell section="club" eyebrow={`Hi ${first}`}>
      {pay.length > 0 && (
        <Link href="/club/payments" className="glass flex items-center gap-3 px-4 py-3" style={{ borderColor: "rgba(251,191,36,.45)" }}>
          <span className="flex-1">
            <span className="block text-[16px] font-bold text-[#B45309] dark:text-[#FBBF24]">To pay {money(owed)}</span>
            <span className="text-[13px] text-club-muted">{plural(pay.length, "session")} · tap to see and mark paid</span>
          </span>
          <Chevron className="h-5 w-5 text-club-muted" />
        </Link>
      )}

      <LiveReplies start={upcoming.map(({ id, available, notAvailable, others }) => ({ id, available, notAvailable, others }))}>
        <SectionTitle>Next session</SectionTitle>
        {next ? <SessionCard u={next} me={p.name} highlight /> : <Empty>No nets sessions booked yet. You&apos;ll get a notification when one is.</Empty>}

        {later.length > 0 && (
          <>
            <SectionTitle right={String(later.length)}>Later</SectionTitle>
            {later.map((u) => (
              <SessionCard key={u.id} u={u} me={p.name} />
            ))}
          </>
        )}
      </LiveReplies>

      <SectionTitle right={season.year}>My nets</SectionTitle>
      <div className="grid grid-cols-2 gap-2.5">
        <Stat label="Sessions attended" value={String(season.attended)} />
        <Stat label="Attendance" value={season.pct == null ? "—" : `${season.pct}%`} />
        {/* No running total of what's been paid: late in the season it would only put players off. */}
        <div className="glass col-span-2 flex items-center justify-between px-3.5 py-3">
          <span className="text-[15px] font-semibold text-club-muted">Owed now</span>
          <span className="text-[22px] font-bold tabular-nums">{money(owed)}</span>
        </div>
      </div>

      <SectionTitle>Past sessions</SectionTitle>
      {recent.length ? (
        <section className="glass overflow-hidden opacity-60" aria-label="Past sessions, nothing to do">
          {recent.map((r) => (
            <Past key={r.id} r={r} />
          ))}
        </section>
      ) : (
        <Empty>No nets sessions yet.</Empty>
      )}
    </Shell>
  );
}

/** One upcoming session with Available / Not available. The next one is highlighted. */
function SessionCard({ u, me, highlight = false }: { u: Upcoming; me: string; highlight?: boolean }) {
  return (
    <section
      className={`glass flex flex-col gap-2 p-4 ${highlight ? "ring-2 ring-club" : ""}`}
      style={highlight ? { background: "rgb(var(--club) / 0.12)" } : undefined}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={highlight ? "text-[20px] font-bold" : "text-[17px] font-semibold"}>{dayLabel(u.session_date)}</span>
        {u.paid ? (
          <Pill kind="paid">Paid ✓</Pill>
        ) : u.reply === "in" ? (
          <Pill kind="paid">You&apos;re in</Pill>
        ) : u.reply === "out" ? (
          <Pill kind="grey">Not coming</Pill>
        ) : (
          <Pill kind="due">Reply</Pill>
        )}
      </div>
      <div className="text-[15px] text-club-ink2">
        {u.venue || "Nets"} · {money(u.fee)} · {u.team}
      </div>
      <ReplyCount id={u.id} />
      {!u.paid && (
        <div className="mt-1 grid grid-cols-2 gap-2">
          <ReplyButton id={u.id} reply="in" on={u.reply === "in"} label="Available" />
          <ReplyButton id={u.id} reply="out" on={u.reply === "out"} label="Not available" />
        </div>
      )}
      {u.reply === "in" && <WhoIsIn id={u.id} me={me} />}
    </section>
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
    <div className="glass px-3.5 py-3">
      <div className="text-[22px] font-bold tabular-nums">{value}</div>
      <div className="text-[13px] font-semibold text-club-muted">{label}</div>
    </div>
  );
}
