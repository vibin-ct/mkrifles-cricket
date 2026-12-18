import "server-only";
import { q } from "./db";
import { named } from "./format";
import type { Member } from "./members";
import { calc, owes, today, type CalcRow, type RawRow } from "./rules";

/*
 * The player's own area. Every query here is filtered by the signed-in member's linked player id
 * (never an id from the URL or a form), so nobody can see another player's payments or details.
 */

export type MyPlayer = { id: number; name: string; team_id: number; team: string; role: string };
export type NextNets = { id: number; session_date: string; venue: string; fee: number; listed: number; onList: boolean } | null;
export type Fixture = { id: number; match_date: string; opponent: string; venue: string; home_away: string; tournament: string; played: boolean; selected: boolean };
export type Season = { year: string; sessions: number; attended: number; pct: number | null; games: number; teamGames: number };

/** The signed-in member's own player (read together with their account, so it costs no extra query). */
export function playerOf(m: Member): MyPlayer | null {
  return m.player_id && m.team_id ? { id: m.player_id, name: m.player ?? "", team_id: m.team_id, team: m.team ?? "", role: m.plays_as ?? "" } : null;
}

/** All my nets rows (attendance and payments), newest first. */
export type MyRow = CalcRow & { paid_by: string | null };
export async function myRows(playerId: number): Promise<MyRow[]> {
  const rows = (await q(
    `select sp.id, sp.session_id, s.team_id, t.name as team, s.session_date::text as session_date,
            coalesce(s.venue, '') as venue, coalesce(s.fee, 0)::float8 as fee, sp.player_id, p.name as player,
            coalesce(sp.attended, false) as attended, coalesce(sp.paid, false) as paid,
            coalesce(sp.amount_paid, 0)::float8 as amount_paid, sp.paid_date::text as paid_date, sp.paid_by
     from session_players sp join sessions s on s.id = sp.session_id
     join teams t on t.id = s.team_id join players p on p.id = sp.player_id
     where sp.player_id = $1 order by s.session_date desc, s.id desc`,
    [playerId],
  )) as (RawRow & { paid_by: string | null })[];
  const now = today();
  return rows.map((r) => ({ ...calc(r, now), paid_by: r.paid_by }));
}

/** The next nets session for my team, and whether I'm on its list. */
export async function nextNets(p: MyPlayer): Promise<NextNets> {
  const r = await q(
    `select s.id, s.session_date::text as session_date, coalesce(s.venue, '') as venue, coalesce(s.fee, 0)::float8 as fee,
            (select count(*) from session_players x where x.session_id = s.id)::int as listed,
            exists (select 1 from session_players x where x.session_id = s.id and x.player_id = $2) as "onList"
     from sessions s where s.team_id = $1 and s.session_date >= $3::date order by s.session_date, s.id limit 1`,
    [p.team_id, p.id, today()],
  );
  return (r[0] as NextNets) ?? null;
}

/** My team's matches in active tournaments: coming up (soonest first) and played (latest first). */
export async function myFixtures(p: MyPlayer): Promise<{ upcoming: Fixture[]; played: Fixture[] }> {
  const now = today();
  const rows = (await q(
    `select m.id, m.match_date::text as match_date, m.opponent, coalesce(m.venue, '') as venue,
            coalesce(m.home_away, 'Home') as home_away, t.name as tournament,
            exists (select 1 from match_players x where x.match_id = m.id and x.player_id = $3) as selected,
            (m.match_date < $2::date and exists (select 1 from match_players x where x.match_id = m.id and x.player_id = $3)) as played
     from matches m join tournaments t on t.id = m.tournament_id
     where m.team_id = $1 and coalesce(t.active, true)
     order by m.match_date, m.id`,
    [p.team_id, now, p.id],
  ).then(named)) as Fixture[];
  // Today's match counts as coming up.
  return { upcoming: rows.filter((m) => m.match_date >= now), played: rows.filter((m) => m.match_date < now).reverse() };
}

/** Matches this calendar year: how many I played, out of how many my team had. */
export async function seasonGames(p: MyPlayer): Promise<Pick<Season, "games" | "teamGames">> {
  const now = today();
  const g = await q(
    `select count(*) filter (where exists (select 1 from match_players x where x.match_id = m.id and x.player_id = $2))::int as games,
            count(*)::int as "teamGames"
     from matches m where m.team_id = $1 and m.match_date < $3::date and m.match_date >= $4::date`,
    [p.team_id, p.id, now, `${now.slice(0, 4)}-01-01`],
  );
  return { games: g[0]?.games ?? 0, teamGames: g[0]?.teamGames ?? 0 };
}

/** My numbers for this calendar year. */
export function mySeason(rows: CalcRow[], games: Pick<Season, "games" | "teamGames">): Season {
  const now = today();
  const year = now.slice(0, 4);
  const past = rows.filter((r) => r.session_date.startsWith(year) && r.session_date <= now);
  const attended = past.filter((r) => r.attended).length;
  return {
    year,
    sessions: past.length,
    attended,
    pct: past.length ? Math.round((attended / past.length) * 100) : null,
    ...games,
  };
}

export const owing = (rows: CalcRow[]) => rows.filter((r) => owes(r.status));

export type Upcoming = {
  id: number; session_date: string; venue: string; fee: number; team: string; start_time: string; end_time: string;
  available: number; notAvailable: number; reply: "in" | "out" | null; paid: boolean;
  /** Everyone else who said Available, in the order they replied. Only filled once I've said Available myself. */
  others: string[];
};
export type LiveReply = Pick<Upcoming, "id" | "available" | "notAvailable" | "others">;

/** Upcoming nets for my team (and any I've been put on), with reply counts and my own reply. */
export async function upcomingNets(p: MyPlayer): Promise<Upcoming[]> {
  return (await q(
    `select s.id, s.session_date::text as session_date, coalesce(s.venue, '') as venue, coalesce(s.fee, 0)::float8 as fee, t.name as team, coalesce(to_char(s.start_time, 'HH24:MI'), '') as start_time, coalesce(to_char(s.end_time, 'HH24:MI'), '') as end_time,
            (select count(*) from session_replies r where r.session_id = s.id and r.reply = 'in')::int as available,
            (select count(*) from session_replies r where r.session_id = s.id and r.reply = 'out')::int as "notAvailable",
            (select r.reply from session_replies r where r.session_id = s.id and r.player_id = $2) as reply,
            coalesce((select x.paid from session_players x where x.session_id = s.id and x.player_id = $2), false) as paid,
            coalesce((select json_agg(o.name order by r.at, o.name) from session_replies r join players o on o.id = r.player_id
                      where r.session_id = s.id and r.reply = 'in' and r.player_id <> $2
                        and exists (select 1 from session_replies me where me.session_id = s.id and me.player_id = $2 and me.reply = 'in')),
                     '[]'::json) as others
     from sessions s join teams t on t.id = s.team_id
     where s.session_date >= $3::date
       and (s.team_id = $1 or exists (select 1 from session_players x where x.session_id = s.id and x.player_id = $2))
     order by s.session_date, s.id limit 6`,
    [p.team_id, p.id, today()],
  )) as Upcoming[];
}

/** "Went to it": the nets manager ticked Came, or I said Available and the manager hasn't marked me absent.
 *  Only these sessions can be paid. Expects aliases sp (session_players) and r (session_replies). */
export const ATTENDED = `(coalesce(sp.attended, false) or (r.reply = 'in' and coalesce(sp.attended_by, '') <> 'manager'))`;

/** Past or today's sessions I said I'd come to or was put on, not yet paid: the "I've paid" list. */
export async function toPay(p: MyPlayer): Promise<{ id: number; session_date: string; venue: string; fee: number; owed: number }[]> {
  return (await q(
    `select s.id, s.session_date::text as session_date, coalesce(s.venue, '') as venue, coalesce(s.fee, 0)::float8 as fee,
            greatest(coalesce(s.fee, 0) - coalesce(sp.amount_paid, 0), 0)::float8 as owed
     from sessions s
     left join session_players sp on sp.session_id = s.id and sp.player_id = $1
     left join session_replies r on r.session_id = s.id and r.player_id = $1
     where s.session_date <= $2::date and coalesce(s.fee, 0) > 0
       and not coalesce(sp.paid, false)
       and ${ATTENDED}
       and s.session_date >= ($2::date - 120)
     order by s.session_date desc limit 10`,
    [p.id, today()],
  )) as { id: number; session_date: string; venue: string; fee: number; owed: number }[];
}

export type Recent = { id: number; session_date: string; venue: string; fee: number; state: "paid" | "owes" | "missed" | "free" };

/** My team's last few sessions (and any I went to), for the greyed-out history on My Club › Nets. */
export async function recentNets(p: MyPlayer): Promise<Recent[]> {
  const rows = (await q(
    `select s.id, s.session_date::text as session_date, coalesce(s.venue, '') as venue, coalesce(s.fee, 0)::float8 as fee,
            coalesce(sp.paid, false) as paid, ${ATTENDED} as went
     from sessions s
     left join session_players sp on sp.session_id = s.id and sp.player_id = $2
     left join session_replies r on r.session_id = s.id and r.player_id = $2
     where s.session_date < $3::date and (s.team_id = $1 or sp.id is not null)
     order by s.session_date desc, s.id desc limit 5`,
    [p.team_id, p.id, today()],
  )) as { id: number; session_date: string; venue: string; fee: number; paid: boolean; went: boolean }[];
  return rows.map((r) => ({
    id: r.id, session_date: r.session_date, venue: r.venue, fee: r.fee,
    state: !r.went ? "missed" : r.paid ? "paid" : r.fee > 0 ? "owes" : "free",
  }));
}

export type MatchFee = { id: number; match_date: string; opponent: string; team: string; fee: number; paid: boolean; paid_by: string | null };

/** Match fees for games I was picked for, from match day on: what I owe, and what's been paid. */
export async function myMatchFees(p: MyPlayer): Promise<{ owed: MatchFee[]; paid: MatchFee[] }> {
  const rows = (await q(
    `select m.id, m.match_date::text as match_date, m.opponent, t.name as team, coalesce(m.fee, 0)::float8 as fee,
            coalesce(mp.paid, false) as paid, mp.paid_by
     from match_players mp join matches m on m.id = mp.match_id join teams t on t.id = m.team_id
     where mp.player_id = $1 and m.match_date <= $2::date and coalesce(m.fee, 0) > 0
     order by m.match_date desc, m.id desc limit 40`,
    [p.id, today()],
  ).then(named)) as MatchFee[];
  return { owed: rows.filter((r) => !r.paid), paid: rows.filter((r) => r.paid).slice(0, 8) };
}
