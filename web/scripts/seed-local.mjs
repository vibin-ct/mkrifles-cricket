// Creates a local demo database (PGlite in ./.localdb) with made-up teams, players, sessions and matches.
// Never touches the real Supabase database. Stop `npm run dev` first (PGlite allows one process at a time).
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const dir = path.resolve(process.argv[2] || ".localdb");
fs.rmSync(dir, { recursive: true, force: true });
const db = new PGlite(dir);
await db.waitReady;
await db.exec(fs.readFileSync(path.resolve("lib/schema.sql"), "utf8"));

const day = (n) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const one = async (sql, p) => (await db.query(sql, p)).rows[0];

const first = (await one("insert into teams (name) values ('1st XI') returning id")).id;
const second = (await one("insert into teams (name) values ('2nd XI') returning id")).id;
const names = [
  ["Aarav Patel", "bat"], ["Ben Carter", "ball"], ["Chris Doyle", "both"], ["Dev Sharma", "bat"],
  ["Ethan Hughes", "ball"], ["Faisal Khan", "both"], ["George Mills", "bat"], ["Harry Shaw", "ball"],
  ["Imran Ali", "both"], ["Jack Turner", "bat"], ["Karan Mehta", "ball"], ["Liam Brooks", "both"],
  ["Mo Rahman", "bat"], ["Nikhil Rao", "ball"],
];
const ids = [];
for (const [i, [n, r]] of names.entries())
  ids.push((await one("insert into players (team_id, name, contact, active, role) values ($1, $2, '', $3, $4) returning id", [first, n, i !== 13, r])).id);
for (const n of ["Oscar Reid", "Pete Lawson", "Raj Gill", "Sam Wood", "Tom Price"])
  await db.query("insert into players (team_id, name, contact, active, role) values ($1, $2, '', true, 'both')", [second, n]);

// Five past sessions and one upcoming. Older ones fully paid; recent ones with some still owing.
const plan = [-35, -28, -21, -14, -7, 5];
for (const [k, off] of plan.entries()) {
  const sid = (await one("insert into sessions (team_id, session_date, venue, fee, notes) values ($1, $2, $3, 8, '') returning id", [first, day(off), k % 2 ? "Indoor school" : "Club nets"])).id;
  for (const [i, pid] of ids.slice(0, 13).entries()) {
    const past = off < 0;
    const came = past && (i + k) % 4 !== 0;
    const paid = came && (k < 3 || (i + k) % 3 !== 0);
    const part = came && !paid && i % 2 === 0 ? 4 : 0;
    await db.query(
      "insert into session_players (session_id, player_id, attended, paid, amount_paid, paid_date) values ($1, $2, $3, $4, $5, $6)",
      [sid, pid, came, paid, paid ? 8 : part, paid || part ? day(off) : null],
    );
  }
}

const tour = (await one("insert into tournaments (name, season, active) values ('Beds League', $1, true) returning id", [day(0).slice(0, 4)])).id;
for (const [k, [off, opp, ha]] of [[-20, "Bedford CC", "Home"], [-13, "Luton Town", "Away"], [-6, "Ampthill", "Home"], [6, "Leighton", "Away"]].entries()) {
  const mid = (await one("insert into matches (tournament_id, team_id, match_date, opponent, venue, home_away, notes) values ($1, $2, $3, $4, '', $5, '') returning id", [tour, first, day(off), opp, ha])).id;
  if (off < 0) for (const pid of ids.slice(k, k + 11)) await db.query("insert into match_players (match_id, player_id) values ($1, $2)", [mid, pid]);
}

await db.close();
console.log(`Demo database ready in ${dir}`);
