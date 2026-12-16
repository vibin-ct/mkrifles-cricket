import "server-only";
import { q } from "./db";
import { tidyClub, money, shortDate } from "./format";
import { notifyMembers, vapid } from "./push";
import { today } from "./rules";

/** Hour of the day in the UK (0-23). */
const ukHour = () => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", hour12: false }).format(new Date())) % 24;

/**
 * Match fee reminders: from match day, a push to each picked player who hasn't paid (they or the captain marking it paid stops it).
 * Daily for the first 14 days, then weekly; nothing after 60 days. At most one per player per match per day (notification_log).
 */
export async function sendMatchFeeReminders(): Promise<{ players: number; sent: number }> {
  if (!vapid()) return { players: 0, sent: 0 };
  const now = today();
  const due = (await q(
    `select mem.id as member_id, m.id as match_id, m.opponent, m.match_date::text as match_date, coalesce(m.fee, 0)::float8 as fee
     from match_players mp join matches m on m.id = mp.match_id
     join members mem on mem.player_id = mp.player_id and mem.status = 'approved'
     where not coalesce(mp.paid, false) and coalesce(m.fee, 0) > 0
       and m.match_date <= $1::date and m.match_date > ($1::date - 60)
       and (($1::date - m.match_date) < 14 or ($1::date - m.match_date) % 7 = 0)
       and not exists (select 1 from notification_log n where n.member_id = mem.id and n.kind = 'matchfee' and n.ref = m.id and n.day = $1::date)`,
    [now],
  )) as { member_id: number; match_id: number; opponent: string; match_date: string; fee: number }[];
  let sent = 0;
  for (const d of due) {
    // Log first, so two runs at once can't both send it.
    const claimed = await q(
      "insert into notification_log (member_id, kind, ref, day) values ($1, 'matchfee', $2, $3::date) on conflict do nothing returning 1",
      [d.member_id, d.match_id, now],
    );
    if (!claimed.length) continue;
    try {
      sent += (
        await notifyMembers([d.member_id], {
          title: `Match fee: ${money(d.fee)}`,
          body: `vs ${tidyClub(d.opponent)} on ${shortDate(d.match_date)}. Tap I've paid once you've paid the captain.`,
          url: "/club/payments",
        })
      ).sent;
    } catch {
      // One phone failing never stops the rest.
    }
  }
  return { players: due.length, sent };
}

/**
 * Runs the reminders once a day, after 6pm UK time, the first time anyone opens the app after that.
 * (A scheduler can also call /api/cron/reminders.) The settings row makes sure it only runs once a day.
 */
export async function remindersIfDue(): Promise<void> {
  if (!vapid() || ukHour() < 18) return;
  const now = today();
  const mine = await q(
    `insert into settings (name, value) values ('reminders_ran', $1)
     on conflict (name) do update set value = excluded.value where settings.value is distinct from excluded.value returning 1`,
    [now],
  );
  if (mine.length) await sendMatchFeeReminders();
}
