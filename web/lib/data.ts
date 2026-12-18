import { cache } from "react";
import "server-only";
import { q } from "./db";
import { named } from "./format";
import { calc, owes, today, type CalcRow, type RawRow } from "./rules";

export type Team = { id: number; name: string };
export type Player = { id: number; team_id: number; name: string; contact: string; active: boolean; role: string };
export type Tournament = { id: number; name: string; season: string; active: boolean };

/** Read once per page view, however many components ask. */
export const getTeams = cache(async (): Promise<Team[]> => (await q("select id, name from teams order by name")) as Team[]);

/** The team from ?team=, else the first team. */
export function pickTeam(teams: Team[], param?: string): Team | undefined {
  return teams.find((t) => String(t.id) === param) ?? teams[0];
}

export async function getPlayers(teamId: number, activeOnly = false): Promise<Player[]> {
  return (await q(
    `select id, team_id, name, coalesce(contact, '') as contact, coalesce(active, true) as active,
            coalesce(role, '') as role from players where team_id = $1 ${activeOnly ? "and coalesce(active, true)" : ""}
     order by name`,
    [teamId],
  )) as Player[];
}

/**
 * Attendance rows with money worked out, for a team (or the whole club). Narrow it to one session or
 * a date range whenever possible: the database then reads only those rows, using its indexes.
 */
export async function allRows(teamId?: number, opts: { sessionId?: number; from?: string; to?: string } = {}): Promise<CalcRow[]> {
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, v: unknown) => {
    params.push(v);
    where.push(sql.replace("?", `$${params.length}`));
  };
  if (opts.sessionId) add("sp.session_id = ?", opts.sessionId);
  else if (teamId) add("s.team_id = ?", teamId);
  if (opts.from) add("s.session_date >= ?::date", opts.from);
  if (opts.to) add("s.session_date <= ?::date", opts.to);
  const rows = (await q(
    `select sp.id, sp.session_id, s.team_id, t.name as team, s.session_date::text as session_date,
            coalesce(s.venue, '') as venue, coalesce(s.fee, 0)::float8 as fee, coalesce(to_char(s.start_time, 'HH24:MI'), '') as start_time, coalesce(to_char(s.end_time, 'HH24:MI'), '') as end_time, sp.player_id, p.name as player,
            coalesce(sp.attended, false) as attended, coalesce(sp.paid, false) as paid,
            coalesce(sp.amount_paid, 0)::float8 as amount_paid, sp.paid_date::text as paid_date
     from session_players sp join sessions s on s.id = sp.session_id
     join teams t on t.id = s.team_id join players p on p.id = sp.player_id
     ${where.length ? `where ${where.join(" and ")}` : ""}`,
    params,
  )) as RawRow[];
  const now = today();
  return rows.map((r) => calc(r, now));
}

export type SessionInfo = {
  id: number;
  team_id: number;
  session_date: string;
  venue: string;
  fee: number;
  notes: string;
  /** "19:00", or "" when not set. */
  start_time: string;
  end_time: string;
};

export async function getSessions(teamId: number): Promise<SessionInfo[]> {
  return (await q(
    `select id, team_id, session_date::text as session_date, coalesce(venue, '') as venue,
            coalesce(fee, 0)::float8 as fee, coalesce(notes, '') as notes
     from sessions where team_id = $1 order by session_date desc, id desc`,
    [teamId],
  )) as SessionInfo[];
}

export async function getSession(id: number): Promise<SessionInfo | undefined> {
  const r = await q(
    `select id, team_id, session_date::text as session_date, coalesce(venue, '') as venue,
            coalesce(fee, 0)::float8 as fee, coalesce(notes, '') as notes, coalesce(to_char(start_time, 'HH24:MI'), '') as start_time, coalesce(to_char(end_time, 'HH24:MI'), '') as end_time from sessions where id = $1`,
    [id],
  );
  return r[0] as SessionInfo | undefined;
}

export type SessionCard = SessionInfo & {
  players: number;
  came: number;
  owed: number;
  due: number;
  got: number;
  completed: boolean;
  upcoming: boolean;
};

/** Every session of a team with its totals (same rules as calc/summarise), added up by the database. */
export async function getSessionCards(teamId: number, now = today()): Promise<SessionCard[]> {
  const rows = (await q(
    `select s.id, s.team_id, s.session_date::text as session_date, coalesce(s.venue, '') as venue,
            coalesce(s.fee, 0)::float8 as fee, coalesce(s.notes, '') as notes, coalesce(to_char(s.start_time, 'HH24:MI'), '') as start_time, coalesce(to_char(s.end_time, 'HH24:MI'), '') as end_time,
            count(x.id)::int as players, (count(*) filter (where x.attended))::int as came,
            (count(*) filter (where x.due > 0))::int as owed, coalesce(sum(x.due), 0)::float8 as due, coalesce(sum(x.amount), 0)::float8 as got
     from sessions s
     left join lateral (
       select sp.id, coalesce(sp.attended, false) as attended, coalesce(sp.amount_paid, 0) as amount,
              case when coalesce(sp.attended, false) and not coalesce(sp.paid, false)
                   then greatest(coalesce(s.fee, 0) - coalesce(sp.amount_paid, 0), 0) else 0 end as due
       from session_players sp where sp.session_id = s.id) x on true
     where s.team_id = $1 group by s.id order by s.session_date desc, s.id desc`,
    [teamId],
  )) as Omit<SessionCard, "completed" | "upcoming">[];
  return rows.map((c) => ({ ...c, completed: c.session_date <= now && c.came > 0 && c.owed === 0, upcoming: c.session_date > now }));
}

/** Completed = held, someone attended, and nobody still owes. */
export function summarise(s: SessionInfo, rows: CalcRow[], now = today()): SessionCard {
  const mine = rows.filter((r) => r.session_id === s.id);
  const came = mine.filter((r) => r.attended).length;
  const owed = mine.filter((r) => owes(r.status)).length;
  return {
    ...s,
    players: mine.length,
    came,
    owed,
    due: mine.reduce((a, r) => a + r.outstanding, 0),
    got: mine.reduce((a, r) => a + r.amount_paid, 0),
    completed: s.session_date <= now && came > 0 && owed === 0,
    upcoming: s.session_date > now,
  };
}

export async function getTournaments(activeOnly = false): Promise<Tournament[]> {
  return (await q(
    `select id, name, coalesce(season, '') as season, coalesce(active, true) as active from tournaments
     ${activeOnly ? "where coalesce(active, true)" : ""} order by name`,
  )) as Tournament[];
}

export type Match = {
  id: number;
  fee: number;
  paid: number;
  tournament_id: number;
  team_id: number;
  match_date: string;
  opponent: string;
  venue: string;
  home_away: string;
  picked: number;
};

export async function getMatches(tournamentId: number, teamId: number): Promise<Match[]> {
  return (await q(
    `select m.id, m.tournament_id, m.team_id, m.match_date::text as match_date, m.opponent,
            coalesce(m.venue, '') as venue, coalesce(m.home_away, 'Home') as home_away, coalesce(m.fee, 0)::float8 as fee,
            (select count(*) from match_players x where x.match_id = m.id)::int as picked,
            (select count(*) from match_players x where x.match_id = m.id and coalesce(x.paid, false))::int as paid
     from matches m where m.tournament_id = $1 and m.team_id = $2 order by m.match_date desc, m.id desc`,
    [tournamentId, teamId],
  ).then(named)) as Match[];
}

/** Matches each player has played in a tournament for a team, optionally up to a date / not counting one match. */
export async function getAppearances(tournamentId: number, teamId: number, opts: { upto?: string; exclude?: number } = {}) {
  const rows = await q(
    `select x.player_id, m.id as match_id, m.match_date::text as match_date from match_players x
     join matches m on m.id = x.match_id where m.tournament_id = $1 and m.team_id = $2`,
    [tournamentId, teamId],
  );
  const out = new Map<number, { played: number; last: string | null }>();
  for (const r of rows) {
    if (opts.upto && r.match_date > opts.upto) continue;
    if (opts.exclude && r.match_id === opts.exclude) continue;
    const o = out.get(r.player_id) ?? { played: 0, last: null };
    o.played += 1;
    if (!o.last || r.match_date > o.last) o.last = r.match_date;
    out.set(r.player_id, o);
  }
  return out;
}
