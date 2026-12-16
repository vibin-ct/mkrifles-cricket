// Database design checks, run on an in-memory copy of the schema (never the real database).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { addBulk } from "./bulk.mjs";

const schema = fs.readFileSync(new URL("../../lib/schema.sql", import.meta.url), "utf8");
const dbTs = fs.readFileSync(new URL("../../lib/db.ts", import.meta.url), "utf8");
let db, ids;
before(async () => {
  db = new PGlite();
  await db.exec(schema);
  ids = await addBulk(db);
  await db.exec("analyze");
});
after(() => db?.close());
const rows = async (sql, p) => (await db.query(sql, p)).rows;

test("every foreign key is the first column of an index (fast joins and deletes)", async () => {
  const fks = await rows(`
    select c.conrelid::regclass::text as tbl, a.attname as col
    from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f'`);
  assert.ok(fks.length >= 7);
  for (const { tbl, col } of fks) {
    const ix = await rows(
      `select 1 from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
       where i.indrelid = $1::regclass and a.attname = $2`,
      [tbl, col],
    );
    assert.ok(ix.length, `${tbl}.${col} has no index`);
  }
});

test("indexes created in production at start-up match the schema file", () => {
  for (const name of ["login_attempts", "ix_session_players_player_id", "ix_match_players_player_id", "ix_matches_team_id", "ix_sessions_session_date", "ix_matches_match_date", "ix_audit_log_target_id"]) {
    assert.ok(schema.includes(name), `${name} missing from schema.sql`);
    assert.ok(dbTs.includes(`name: "${name}"`), `${name} missing from ENSURE in db.ts`);
  }
});

test("every table is locked with row-level security at start-up", async () => {
  const locked = new Set([.../export const LOCKED = \[([\s\S]*?)\];/.exec(dbTs)[1].matchAll(/"(\w+)"/g)].map((m) => m[1]));
  const tables = (await rows("select tablename::text as n from pg_tables where schemaname = 'public'")).map((r) => r.n);
  assert.ok(tables.length >= 15);
  for (const t of tables) assert.ok(locked.has(t), `${t} isn't in LOCKED`);
});

test("hot queries use indexes, not full table scans", async () => {
  await db.exec("set enable_seqscan = off"); // small tables otherwise make the planner pick scans anyway
  const plan = async (sql, p) => (await rows(`explain ${sql}`, p)).map((r) => r["QUERY PLAN"]).join("\n");
  const checks = [
    ["attendance of one session", "select * from session_players where session_id = $1", [5]],
    ["one player's history", "select * from session_players where player_id = $1", [5]],
    ["team's sessions by date", "select * from sessions where team_id = $1 order by session_date desc", [ids.team]],
    ["team's players", "select * from players where team_id = $1 order by name", [ids.team]],
    ["tournament fixtures", "select * from matches where tournament_id = $1 and team_id = $2", [ids.tour, ids.team]],
    ["coming up, all teams", "select * from sessions where session_date >= $1::date", ["2030-01-01"]],
    ["my account history", "select * from audit_log where target_id = $1", [1]],
    ["picked XI", "select * from match_players where match_id = $1", [3]],
    ["login limit lookup", "select * from login_attempts where key = $1", ["nets:x"]],
  ];
  for (const [what, sql, p] of checks) assert.match(await plan(sql, p), /Index|Bitmap/, what);
  await db.exec("reset enable_seqscan");
});

test("the slowest page query (all attendance rows for a team) stays fast with 12,000 rows", async () => {
  const sql = `select sp.id, s.session_date::text, coalesce(s.fee, 0)::float8, p.name, sp.attended, sp.paid
     from session_players sp join sessions s on s.id = sp.session_id join teams t on t.id = s.team_id
     join players p on p.id = sp.player_id where s.team_id = $1`;
  const n = (await rows("select count(*)::int as n from session_players")).at(0).n;
  assert.ok(n >= 10_000, `only ${n} rows`);
  const t0 = performance.now();
  for (let i = 0; i < 5; i++) await rows(sql, [ids.team]);
  const ms = (performance.now() - t0) / 5;
  assert.ok(ms < 400, `took ${ms.toFixed(0)} ms`);
});

test("unique rules stop duplicate sessions, players and picks", async () => {
  const s = (await rows("select team_id, session_date, venue from sessions limit 1"))[0];
  await assert.rejects(db.query("insert into sessions (team_id, session_date, venue) values ($1, $2, $3)", [s.team_id, s.session_date, s.venue]));
  const p = (await rows("select team_id, name from players limit 1"))[0];
  await assert.rejects(db.query("insert into players (team_id, name) values ($1, $2)", [p.team_id, p.name]));
  const m = (await rows("select match_id, player_id from match_players limit 1"))[0];
  await assert.rejects(db.query("insert into match_players (match_id, player_id) values ($1, $2)", [m.match_id, m.player_id]));
  await assert.rejects(db.query("insert into session_players (session_id, player_id) values (999999, 1)"), /foreign key/);
});

test("values are always sent as parameters: SQL in data is stored as plain text", async () => {
  const evil = "x'); drop table teams; --";
  await db.query("insert into teams (name) values ($1)", [evil]);
  assert.equal((await rows("select name from teams where name = $1", [evil])).length, 1);
  assert.ok((await rows("select count(*)::int as n from teams"))[0].n >= 2);
});
