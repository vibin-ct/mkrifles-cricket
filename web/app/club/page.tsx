import { redirect } from "next/navigation";
import { iPaid, replyNets, undoIPaid } from "@/app/actions";
import Shell from "@/components/Shell";
import { Empty, Pill, SectionTitle } from "@/components/ui";
import { requireArea } from "@/lib/auth";
import { dayLabel, money, plural, shortDate } from "@/lib/format";
import { getMember } from "@/lib/members";
import { myPlayer, myRows, mySeason, toPay, upcomingNets } from "@/lib/me";
import { PAID, PART, PENDING } from "@/lib/rules";

/** My Club › Nets: reply to upcoming sessions, mark what I've paid, my nets numbers. Only my own data. */
export default async function ClubNetsPage() {
  await requireArea("app", "/club");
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

  const [rows, upcoming, pay] = await Promise.all([myRows(p.id), upcomingNets(p), toPay(p)]);
  const season = await mySeason(p, rows);
  const owedNow = pay.reduce((t, r) => t + r.owed, 0);
  const history = rows.filter((r) => r.attended || r.amount_paid > 0).slice(0, 6);

  return (
    <Shell section="club" eyebrow={`Hi ${first}`}>
      {/* Coming up: Available / Not available */}
      <SectionTitle right={upcoming.length ? String(upcoming.length) : undefined}>Coming up</SectionTitle>
      {upcoming.length === 0 && <Empty>No nets sessions booked yet. You&apos;ll get a notification when one is.</Empty>}
      {upcoming.map((u) => (
        <section key={u.id} className="glass flex flex-col gap-2 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[17px] font-semibold">{dayLabel(u.session_date)}</span>
            {u.reply === "in" ? <Pill kind="paid">You&apos;re in</Pill> : u.reply === "out" ? <Pill kind="grey">Not coming</Pill> : <Pill kind="due">Reply</Pill>}
          </div>
          <div className="text-[15px] text-club-ink2">
            {u.venue || "Nets"} · {money(u.fee)} · {u.team}
          </div>
          <div className="text-[14px] text-club-muted">
            {u.available} available · {u.notAvailable} not
          </div>
          <div className="mt-1 grid grid-cols-2 gap-2">
            <form action={replyNets}>
              <input type="hidden" name="session" value={u.id} />
              <input type="hidden" name="reply" value="in" />
              <button className={`${u.reply === "in" ? "btn-primary" : "btn-ghost"} w-full`} aria-pressed={u.reply === "in"}>
                {u.reply === "in" ? "✓ Available" : "Available"}
              </button>
            </form>
            <form action={replyNets}>
              <input type="hidden" name="session" value={u.id} />
              <input type="hidden" name="reply" value="out" />
              <button className={`${u.reply === "out" ? "btn-primary" : "btn-ghost"} w-full`} aria-pressed={u.reply === "out"}>
                {u.reply === "out" ? "✓ Not available" : "Not available"}
              </button>
            </form>
          </div>
        </section>
      ))}

      {/* To pay: one tap marks came + paid */}
      {pay.length > 0 ? (
        <section className="glass flex flex-col p-4" style={{ borderColor: "rgba(251,191,36,.35)" }}>
          <div className="flex items-center justify-between">
            <div className="text-[19px] font-bold text-[#B45309] dark:text-[#FBBF24]">To pay {money(owedNow)}</div>
            <span className="text-[13px] text-club-muted">{plural(pay.length, "session")}</span>
          </div>
          {pay.map((r) => (
            <form key={r.id} action={iPaid} className="flex items-center gap-3 border-t border-club/10 py-2.5 first-of-type:mt-2">
              <input type="hidden" name="session" value={r.id} />
              <span className="min-w-0 flex-1 text-[15px]">
                {shortDate(r.session_date)} · {r.venue || "Nets"}
                <span className="block text-[13px] font-semibold tabular-nums text-club-muted">{money(r.owed)}</span>
              </span>
              <button className="btn-primary h-10 px-4 text-[15px]">I&apos;ve paid</button>
            </form>
          ))}
          <p className="mt-1 text-[13px] text-club-muted">
            Pay the nets manager as usual, then tap I&apos;ve paid. It marks you as there and paid; the nets manager can correct it.
          </p>
        </section>
      ) : (
        <section className="glass flex items-center justify-between p-4">
          <span className="text-[16px] font-semibold">Nothing to pay</span>
          <Pill kind="paid">All paid ✓</Pill>
        </section>
      )}

      {/* My nets numbers */}
      <SectionTitle right={season.year}>My nets</SectionTitle>
      <div className="grid grid-cols-2 gap-2.5">
        <Stat label="Sessions attended" value={String(season.attended)} />
        <Stat label="Attendance" value={season.pct == null ? "—" : `${season.pct}%`} />
        <Stat label="Paid this year" value={money(season.paid)} />
        <Stat label="Owed now" value={money(owedNow)} />
      </div>

      <SectionTitle right={history.length ? `last ${history.length}` : undefined}>My payments</SectionTitle>
      {history.length ? (
        <section className="glass overflow-hidden">
          {history.map((r) => {
            const due = r.status === PENDING || r.status === PART;
            return (
              <div key={r.id} className="flex items-center gap-3 border-t border-club/10 px-4 py-3 first:border-t-0">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-semibold">
                    {shortDate(r.session_date)} · {r.venue || "Nets"}
                  </div>
                  <div className="text-[13px] text-club-muted">{money(r.expected)}</div>
                </div>
                {r.status === PAID && r.paid_by === "player" ? (
                  <form action={undoIPaid} className="flex items-center gap-2">
                    <input type="hidden" name="session" value={r.session_id} />
                    <Pill kind="paid">Paid · by you</Pill>
                    <button className="text-[14px] font-semibold text-club">Undo</button>
                  </form>
                ) : (
                  <Pill kind={r.status === PAID ? "paid" : due ? "due" : "grey"}>{r.status === PAID ? "Paid" : due ? `Owes ${money(r.outstanding)}` : r.status}</Pill>
                )}
              </div>
            );
          })}
        </section>
      ) : (
        <Empty>No nets sessions yet.</Empty>
      )}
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
