import "server-only";
import { q } from "./db";
import { calc, owes, today, type CalcRow, type RawRow } from "./rules";

/*
 * The player's own area. Every query here is filtered by the signed-in member's linked player id
 * (never an id from the URL or a form), so nobody can see another player's payments or details.
 */

export type MyPlayer = { id: number; name: string; team_id: number; team: string; role: string };
export type NextNets = { id: number; session_date: string; venue: string; fee: number; listed: number; onList: boolean } | null;
export type Fixture = { id: number; match_date: string; opponent: string; venue: string; home_away: string; tournament: string; played: boolean };
export type Season = { year: string; sessions: number; attended: number; pct: number | null; games: number; teamGames: number; paid: number };

export async function myPlayer(playerId: number): Promise<MyPlayer | null> {
  const r = await q(
    `select p.id, p.name, p.team_id, t.name as team, coalesce(p.role, '') as role
     from players p join teams t on t.id = p.team_id where p.id = $1`,
    [playerId],
  );
  return (r[0] as MyPlayer | undefined) ?? null;
}

/** All my nets rows (attendance and payments), newest first. */
export async function myRows(playerId: number): Promise<CalcRow[]> {
  const rows = (await q(
    `select sp.id, sp.session_id, s.team_id, t.name as team, s.session_date::text as session_date,
            coalesce(s.venue, '') as venue, coalesce(s.fee, 0)::float8 as fee, sp.player_id, p.name as player,
            coalesce(sp.attended, false) as attended, coalesce(sp.paid, false) as paid,
            coalesce(sp.amount_paid, 0)::float8 as amount_paid, sp.paid_date::text as paid_date
     from session_players sp join sessions s on s.id = sp.session_id
     join teams t on t.id = s.team_id join players p on p.id = sp.player_id
     where sp.player_id = $1 order by s.session_date desc, s.id desc`,
    [playerId],
  )) as RawRow[];
  const now = today();
  return rows.map((r) => calc(r, now));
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
            (m.match_date < $2::date and exists (select 1 from match_players x where x.match_id = m.id and x.player_id = $3)) as played
     from matches m join tournaments t on t.id = m.tournament_id
     where m.team_id = $1 and coalesce(t.active, true)
     order by m.match_date, m.id`,
    [p.team_id, now, p.id],
  )) as Fixture[];
  // Today's match counts as coming up. Selections for future games stay hidden until captains can publish the XI.
  return { upcoming: rows.filter((m) => m.match_date >= now), played: rows.filter((m) => m.match_date < now).reverse() };
}

/** My numbers for this calendar year. */
export async function mySeason(p: MyPlayer, rows: CalcRow[]): Promise<Season> {
  const now = today();
  const year = now.slice(0, 4);
  const past = rows.filter((r) => r.session_date.startsWith(year) && r.session_date <= now);
  const attended = past.filter((r) => r.attended).length;
  const paid = rows
    .filter((r) => r.session_date.startsWith(year))
    .reduce((t, r) => t + (r.paid ? Math.max(r.expected, r.amount_paid) : r.amount_paid), 0);
  const g = await q(
    `select count(*) filter (where exists (select 1 from match_players x where x.match_id = m.id and x.player_id = $2))::int as games,
            count(*)::int as "teamGames"
     from matches m where m.team_id = $1 and m.match_date < $3::date and m.match_date >= $4::date`,
    [p.team_id, p.id, now, `${year}-01-01`],
  );
  return {
    year,
    sessions: past.length,
    attended,
    pct: past.length ? Math.round((attended / past.length) * 100) : null,
    games: g[0]?.games ?? 0,
    teamGames: g[0]?.teamGames ?? 0,
    paid: Math.round(paid * 100) / 100,
  };
}

export const owing = (rows: CalcRow[]) => rows.filter((r) => owes(r.status));
