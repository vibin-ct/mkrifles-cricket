// Adds a large made-up club to a PGlite database, for performance tests (about 12,000 attendance rows).
export async function addBulk(db) {
  const one = async (sql, p) => (await db.query(sql, p)).rows[0];
  const day = (n) => new Date(Date.UTC(2025, 0, 1) + n * 86400000).toISOString().slice(0, 10);
  const team = (await one("insert into teams (name) values ('Perf XI') returning id")).id;
  const players = [];
  for (let i = 0; i < 80; i++)
    players.push((await one("insert into players (team_id, name, contact, active, role) values ($1, $2, '07700900' || lpad($3::text, 3, '0'), true, $4) returning id",
      [team, `Perf Player ${String(i).padStart(2, "0")}`, i, ["bat", "ball", "both", ""][i % 4]])).id);
  await db.query(
    `insert into sessions (team_id, session_date, venue, fee, notes)
     select $1, date '2024-01-01' + g, case when g % 2 = 0 then 'Club nets' else 'Indoor' end, 8, '' from generate_series(0, 399) g`,
    [team],
  );
  await db.query(
    `insert into session_players (session_id, player_id, attended, paid, amount_paid, paid_date)
     select s.id, p.id, (s.id + p.id) % 4 <> 0, (s.id + p.id) % 3 = 0 or s.session_date < date '2025-01-01', case when (s.id + p.id) % 3 = 0 or s.session_date < date '2025-01-01' then 8 else 0 end,
            case when (s.id + p.id) % 3 = 0 or s.session_date < date '2025-01-01' then s.session_date end
     from sessions s cross join lateral (select id from players where team_id = $1 order by id limit 30 offset (s.id % 50)) p
     where s.team_id = $1`,
    [team],
  );
  const tour = (await one("insert into tournaments (name, season, active) values ('Perf League', '2025', true) returning id")).id;
  for (let m = 0; m < 80; m++) {
    const mid = (await one("insert into matches (tournament_id, team_id, match_date, opponent, venue, home_away, notes) values ($1, $2, $3, $4, '', 'Home', '') returning id",
      [tour, team, day(m * 3), `Opponent ${m}`])).id;
    await db.query("insert into match_players (match_id, player_id) select $1, unnest($2::int[])", [mid, players.slice(m % 60, (m % 60) + 11)]);
  }
  return { team, tour };
}
