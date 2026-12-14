import { redirect } from "next/navigation";
import { undoIPaid, undoIPaidMatch } from "@/app/actions";
import ConfirmPay from "@/components/ConfirmPay";
import Shell from "@/components/Shell";
import { Empty, Pill, SectionTitle } from "@/components/ui";
import { requireArea } from "@/lib/auth";
import { dayLabel, money, plural, shortDate } from "@/lib/format";
import { getMember } from "@/lib/members";
import { myMatchFees, myPlayer, myRows, toPay } from "@/lib/me";
import { PAID } from "@/lib/rules";

/** My Club › Payments: what I still owe for nets I went to, and what I've paid. */
export default async function ClubPaymentsPage() {
  await requireArea("app", "/club/payments");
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
  const [pay, rows, fees] = await Promise.all([toPay(p), myRows(p.id), myMatchFees(p)]);
  const owed = pay.reduce((t, r) => t + r.owed, 0);
  const matchOwed = fees.owed.reduce((t, r) => t + r.fee, 0);
  const paid = rows.filter((r) => r.status === PAID).slice(0, 8);

  return (
    <Shell section="club" eyebrow={`Hi ${first}`}>
      {/* Match fees: from match day, for games the captain picked me for. */}
      <SectionTitle right={fees.owed.length ? plural(fees.owed.length, "match", "matches") : undefined}>Match fees</SectionTitle>
      {fees.owed.length ? (
        <section className="glass flex flex-col p-4" style={{ borderColor: "rgba(251,191,36,.35)" }}>
          <div className="text-[19px] font-bold text-[#B45309] dark:text-[#FBBF24]">To pay {money(matchOwed)}</div>
          {fees.owed.map((r) => (
            <div key={r.id} className="flex items-center gap-3 border-t border-club/10 py-2.5 first-of-type:mt-2">
              <span className="min-w-0 flex-1 text-[15px]">
                {shortDate(r.match_date)} · vs {r.opponent}
                <span className="block text-[13px] font-semibold tabular-nums text-club-muted">
                  {money(r.fee)} · {r.team}
                </span>
              </span>
              <ConfirmPay session={r.id} when={dayLabel(r.match_date)} amount={money(r.fee)} back="/club/payments" match={`vs ${r.opponent}`} />
            </div>
          ))}
          <p className="mt-1 text-[13px] text-club-muted">Pay the captain as usual, then tap I&apos;ve paid. Once you or the captain mark it paid, it leaves this list and the reminders stop.</p>
        </section>
      ) : (
        <section className="glass flex items-center justify-between p-4">
          <span className="text-[16px] font-semibold">No match fees to pay</span>
          <Pill kind="paid">All paid ✓</Pill>
        </section>
      )}

      <SectionTitle right={pay.length ? plural(pay.length, "session") : undefined}>Nets</SectionTitle>
      {pay.length ? (
        <section className="glass flex flex-col p-4" style={{ borderColor: "rgba(251,191,36,.35)" }}>
          <div className="text-[19px] font-bold text-[#B45309] dark:text-[#FBBF24]">To pay {money(owed)}</div>
          {pay.map((r) => (
            <div key={r.id} className="flex items-center gap-3 border-t border-club/10 py-2.5 first-of-type:mt-2">
              <span className="min-w-0 flex-1 text-[15px]">
                {shortDate(r.session_date)} · {r.venue || "Nets"}
                <span className="block text-[13px] font-semibold tabular-nums text-club-muted">{money(r.owed)}</span>
              </span>
              <ConfirmPay session={r.id} when={dayLabel(r.session_date)} amount={money(r.owed)} back="/club/payments" />
            </div>
          ))}
          <p className="mt-1 text-[13px] text-club-muted">
            Only sessions you were at. Pay the nets manager as usual, then tap I&apos;ve paid. Once you or the nets manager mark it paid, it
            leaves this list and the reminders stop.
          </p>
        </section>
      ) : (
        <section className="glass flex items-center justify-between p-4">
          <span className="text-[16px] font-semibold">Nothing to pay</span>
          <Pill kind="paid">All paid ✓</Pill>
        </section>
      )}

      {fees.paid.length > 0 && (
        <>
          <SectionTitle right={`last ${fees.paid.length}`}>Match fees paid</SectionTitle>
          <section className="glass overflow-hidden">
            {fees.paid.map((r) => (
              <div key={r.id} className="flex items-center gap-3 border-t border-club/10 px-4 py-3 first:border-t-0">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-semibold">
                    {shortDate(r.match_date)} · vs {r.opponent}
                  </div>
                  <div className="text-[13px] text-club-muted">{money(r.fee)}</div>
                </div>
                {r.paid_by === "player" ? (
                  <form action={undoIPaidMatch} className="flex items-center gap-2">
                    <input type="hidden" name="match" value={r.id} />
                    <Pill kind="paid">Paid · by you</Pill>
                    <button className="text-[14px] font-semibold text-club">Undo</button>
                  </form>
                ) : (
                  <Pill kind="paid">Paid</Pill>
                )}
              </div>
            ))}
          </section>
        </>
      )}

      <SectionTitle right={paid.length ? `last ${paid.length}` : undefined}>Nets paid</SectionTitle>
      {paid.length ? (
        <section className="glass overflow-hidden">
          {paid.map((r) => (
            <div key={r.id} className="flex items-center gap-3 border-t border-club/10 px-4 py-3 first:border-t-0">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-semibold">
                  {shortDate(r.session_date)} · {r.venue || "Nets"}
                </div>
                <div className="text-[13px] text-club-muted">{money(r.amount_paid)}</div>
              </div>
              {r.paid_by === "player" ? (
                <form action={undoIPaid} className="flex items-center gap-2">
                  <input type="hidden" name="session" value={r.session_id} />
                  <input type="hidden" name="back" value="/club/payments" />
                  <Pill kind="paid">Paid · by you</Pill>
                  <button className="text-[14px] font-semibold text-club">Undo</button>
                </form>
              ) : (
                <Pill kind="paid">Paid</Pill>
              )}
            </div>
          ))}
        </section>
      ) : (
        <Empty>No payments yet.</Empty>
      )}
    </Shell>
  );
}
