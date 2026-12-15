// The pilot's separate tables in the shared database: the set-up script, and the check that stops a wrong set-up.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { schemaProblem } from "../../lib/schemaguard.ts";

const script = fs.readFileSync("scripts/pilot-supabase.sql", "utf8");
const schema = fs.readFileSync("lib/schema.sql", "utf8");
const ready = script.replace("'PASTE-PASSWORD-HERE'", "'testonly0123456789testonly'");

test("a deployment without the right DB_SCHEMA refuses to run", () => {
  assert.match(schemaProblem(undefined, null, true) ?? "", /not set/);
  assert.match(schemaProblem(" ", "public", true) ?? "", /not set/);
  assert.match(schemaProblem("mkr_pilot", "public", true) ?? "", /Wrong tables/);
  assert.match(schemaProblem("mkr_pilot", null, true) ?? "", /Wrong tables/);
  assert.equal(schemaProblem("mkr_pilot", "mkr_pilot", true), null);
  assert.equal(schemaProblem(undefined, null, false), null, "local copies don't need it");
});

test("the script refuses to run until a password is chosen", async () => {
  const db = new PGlite();
  await assert.rejects(db.exec(script), /Choose a password/);
  await db.exec("rollback");
  assert.equal((await db.query("select 1 from pg_roles where rolname = 'mkr_pilot'")).rows.length, 0);
  await db.close();
});

test("the pilot gets its own tables and can't read or change the live ones", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mkr-pilot-"));
  let db = new PGlite(dir);
  // "Live" tables with a row, then the script (twice: running it again is harmless).
  await db.exec(schema);
  await db.exec("insert into teams (name) values ('Live team')");
  const shape = "select table_name, column_name, data_type from information_schema.columns where table_schema = $1 order by 1, 2";
  const before = (await db.query(shape, ["public"])).rows;
  await db.exec(ready);
  const out = await db.exec(ready);
  assert.deepEqual(out.at(-1)!.rows, [{ pilot_tables: 15, live_tables_pilot_can_touch: 0 }]);
  assert.deepEqual((await db.query(shape, ["public"])).rows, before, "live tables unchanged");
  assert.deepEqual((await db.query(shape, ["mkr_pilot"])).rows, before, "same tables and columns as the app expects");
  await db.close();

  // Sign in as the pilot, as its Vercel deployment would.
  db = new PGlite({ dataDir: dir, username: "mkr_pilot" });
  // Postgres applies the login's stored settings when it connects; PGlite doesn't, so check it is stored and apply it here.
  const stored = (await db.query("select rolconfig::text as c from pg_roles where rolname = 'mkr_pilot'")).rows;
  assert.deepEqual(stored, [{ c: "{search_path=mkr_pilot}" }]);
  await db.exec("set search_path = mkr_pilot");
  assert.deepEqual((await db.query("select current_user::text as u, current_schema()::text as s")).rows, [{ u: "mkr_pilot", s: "mkr_pilot" }]);
  assert.equal((await db.query("select * from teams")).rows.length, 0, "starts empty");
  await db.exec("insert into teams (name) values ('Pilot team'); alter table members enable row level security; alter table teams add column extra int;");
  for (const sql of ["select * from public.teams", "insert into public.teams (name) values ('x')", "update public.teams set name = 'x'", "delete from public.teams", "alter table public.teams add column x int", "drop table public.teams", "create table public.x (id int)"])
    await assert.rejects(db.query(sql), /permission denied|must be owner/, sql);
  await db.close();

  db = new PGlite(dir);
  assert.deepEqual((await db.query("select name from public.teams")).rows, [{ name: "Live team" }]);
  await db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
