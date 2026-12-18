import "server-only";
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { dbTls } from "./dbtls";
import { schemaProblem } from "./schemaguard";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Row = Record<string, any>;
export type Q = (text: string, params?: unknown[]) => Promise<Row[]>;
type DB = { query: Q; tx: <T>(fn: (q: Q) => Promise<T>) => Promise<T>; close?: () => Promise<void> };

/**
 * One small interface over two databases:
 * - production: Supabase Postgres (the same database the Streamlit app uses), via postgres.js
 * - local demo: PGlite, a Postgres that runs inside Node, when DATABASE_URL starts with "pglite:"
 * Always select dates as ::text and counts as ::int, so both return the same plain values.
 */
/**
 * Accept the same connection string the Streamlit app uses. SQLAlchemy writes it as
 * "postgresql+psycopg2://…?sslmode=require"; postgres.js wants plain "postgresql://…" and
 * gets SSL from its own option, so drop the driver name and the sslmode parameter.
 */
export function normaliseUrl(raw: string): string {
  let u = raw.trim().replace(/^["']|["']$/g, "");
  u = u.replace(/^postgres(?:ql)?\+[a-z0-9_]+:\/\//i, "postgresql://");
  u = u.replace(/([?&])sslmode=[^&]*(&|$)/i, (_m, a: string, b: string) => (b ? a : "")).replace(/[?&]$/, "");
  return u;
}

/**
 * Supabase's pooler on port 5432 runs in session mode: every open connection holds one of only 15
 * seats, so a few Vercel instances (old and new ones overlap after each deploy) used them all and
 * pages failed with "max clients reached in session mode". Port 6543 on the same host is the
 * transaction-mode pooler, which only holds a seat while a query runs. Same database, same login.
 */
export function transactionPooler(u: string): string {
  return u.replace(/(@[^/?]*\.pooler\.supabase\.com):5432(?=[/?]|$)/i, "$1:6543");
}

/**
 * Send JS arrays as Postgres array text ('{1,2,3}'), which "$1::int[]" etc. then cast reliably.
 * postgres.js without prepared statements (needed for Supabase's pooler) sends an array as a single
 * value, so Postgres reported "cannot cast type boolean to boolean[]" and every list save failed.
 */
export function arrayParams(params: unknown[]): unknown[] {
  return params.map((p) =>
    Array.isArray(p)
      ? `{${p.map((v) => (v == null ? "NULL" : `"${String(v).replace(/["\\]/g, "\\$&")}"`)).join(",")}}`
      : p,
  );
}

/** Let at most n tasks run at once; the rest wait in order. */
function slots(n: number) {
  let busy = 0;
  const waiting: (() => void)[] = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (busy >= n) await new Promise<void>((go) => waiting.push(go));
    else busy++;
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else busy--;
    }
  };
}

async function make(): Promise<DB> {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL is not set");
  const url = raw.startsWith("pglite:") ? raw : normaliseUrl(raw);
  if (url.startsWith("pglite:")) {
    const { PGlite } = await import("@electric-sql/pglite");
    const pg = new PGlite(url.slice("pglite:".length) || undefined);
    await pg.waitReady;
    await pg.exec(fs.readFileSync(path.join(process.cwd(), "lib", "schema.sql"), "utf8"));
    const wrap = (c: any): Q => async (t, p = []) => (await c.query(t, arrayParams(p))).rows as Row[];
    await ensureSchema(wrap(pg)); // same check as on Supabase, so tests cover it
    return { query: wrap(pg), tx: (fn) => pg.transaction((t: any) => fn(wrap(t))) as any };
  }
  // prepare:false works with Supabase's transaction pooler; small pool, quickly released, for serverless.
  // The transaction pooler only holds a database seat while a query runs, so 10 per instance is safe
  // (it takes 200 connections), and 40 people at once don't queue behind four.
  const MAX = 10;
  const sql = postgres(transactionPooler(url), {
    ssl: dbTls(url),
    prepare: false,
    max: MAX,
    idle_timeout: 10,
    max_lifetime: 60 * 5,
    connect_timeout: 10,
    fetch_types: false, // saves a catalog query on every new connection; arrays are sent as text (arrayParams)
  });
  /* One query per connection at a time. When more queries run at once than there are connections,
     postgres.js stacks ("pipelines") them on one connection, and Supabase's transaction pooler can
     stall on that: Admin, which loads five things at once, hung. So extra queries wait their turn here. */
  const gate = slots(MAX);
  const wrap = (c: any): Q => async (t, p = []) => Array.from(await c.unsafe(t, arrayParams(p) as any[])) as Row[];
  const run = wrap(sql);
  // Before any change: are these the tables this deployment is meant to use?
  try {
    const schema = process.env.DB_SCHEMA?.trim();
    const actual = schema ? ((await run("select current_schema()::text as n"))[0]?.n as string | null) : null;
    const wrong = schemaProblem(schema, actual, Boolean(process.env.VERCEL));
    if (wrong) throw new Error(wrong);
  } catch (e) {
    await sql.end({ timeout: 0 }).catch(() => {});
    throw e;
  }
  await ensureSchema(run);
  return {
    // The time limit starts when the query does, not while it waits its turn: a busy moment is not a broken connection.
    query: (t, p) => gate(() => limit(run(t, p), READ_MS)),
    tx: (fn) => gate(() => limit(sql.begin((t: any) => fn(wrap(t))) as Promise<any>, TX_MS)) as any,
    close: () => sql.end({ timeout: 0 }),
  };
}

/**
 * Tables and indexes added after the Streamlit app created the database. Checked once per server
 * instance with one catalog query; only missing ones are created, so a normal start runs no DDL.
 * A failure here is logged and ignored: the app works without them (slower lookups, per-instance
 * password limit), and the next instance tries again.
 */
export const ENSURE: { name: string; sql: string }[] = [
  {
    name: "login_attempts",
    sql: `create table if not exists login_attempts (key varchar(120) primary key, fails int not null default 0,
          locked_until timestamptz, updated_at timestamptz not null default now())`,
  },
  // Postgres doesn't index foreign keys by itself; the unique constraints cover the others.
  { name: "ix_session_players_player_id", sql: "create index if not exists ix_session_players_player_id on session_players (player_id)" },
  { name: "ix_match_players_player_id", sql: "create index if not exists ix_match_players_player_id on match_players (player_id)" },
  { name: "ix_matches_team_id", sql: "create index if not exists ix_matches_team_id on matches (team_id)" },
  // Personal accounts (Phase 1).
  {
    name: "members",
    sql: `create table if not exists members (id serial primary key, email varchar(254) not null unique, name varchar(100) not null,
          phone varchar(30) not null default '', pw_hash text not null, status varchar(10) not null default 'pending',
          is_captain boolean not null default false, is_nets boolean not null default false, is_admin boolean not null default false,
          player_id int references players(id) on delete set null, session_version int not null default 1,
          created_at timestamptz not null default now(), decided_at timestamptz, decided_by int, last_seen_at timestamptz)`,
  },
  { name: "ix_members_player_id", sql: "create index if not exists ix_members_player_id on members (player_id)" },
  { name: "ix_members_status", sql: "create index if not exists ix_members_status on members (status)" },
  {
    name: "reset_tokens",
    sql: `create table if not exists reset_tokens (token_hash char(64) primary key, member_id int not null references members(id) on delete cascade,
          expires_at timestamptz not null, used_at timestamptz, created_by int)`,
  },
  { name: "ix_reset_tokens_member_id", sql: "create index if not exists ix_reset_tokens_member_id on reset_tokens (member_id)" },
  {
    name: "audit_log",
    sql: `create table if not exists audit_log (id serial primary key, at timestamptz not null default now(), actor_id int,
          action varchar(40) not null, target_id int, detail text not null default '')`,
  },
  {
    name: "push_subscriptions",
    sql: `create table if not exists push_subscriptions (id serial primary key, member_id int not null references members(id) on delete cascade,
          endpoint text not null unique, p256dh text not null, auth text not null, created_at timestamptz not null default now())`,
  },
  { name: "ix_push_subscriptions_member_id", sql: "create index if not exists ix_push_subscriptions_member_id on push_subscriptions (member_id)" },
  {
    name: "session_replies",
    sql: `create table if not exists session_replies (session_id int not null references sessions(id) on delete cascade,
          player_id int not null references players(id) on delete cascade, reply varchar(3) not null, at timestamptz not null default now(),
          primary key (session_id, player_id))`,
  },
  { name: "ix_session_replies_player_id", sql: "create index if not exists ix_session_replies_player_id on session_replies (player_id)" },
  // "Coming up" and date-range lists, for every team at once.
  { name: "ix_sessions_session_date", sql: "create index if not exists ix_sessions_session_date on sessions (session_date)" },
  { name: "ix_matches_match_date", sql: "create index if not exists ix_matches_match_date on matches (match_date)" },
  { name: "ix_audit_log_target_id", sql: "create index if not exists ix_audit_log_target_id on audit_log (target_id)" },
  // New columns on an existing table (nullable, so the Streamlit app's inserts still work).
  { name: "session_players.attended_by", sql: "alter table session_players add column if not exists attended_by varchar(10)" },
  { name: "session_players.paid_by", sql: "alter table session_players add column if not exists paid_by varchar(10)" },
  { name: "session_players.paid_marked_at", sql: "alter table session_players add column if not exists paid_marked_at timestamptz" },
  // Session times, "From" and "To". Older sessions have none.
  { name: "sessions.start_time", sql: "alter table sessions add column if not exists start_time time" },
  { name: "sessions.end_time", sql: "alter table sessions add column if not exists end_time time" },
  { name: "matches.fee", sql: "alter table matches add column if not exists fee numeric(10,2)" },
  { name: "match_players.paid", sql: "alter table match_players add column if not exists paid boolean" },
  { name: "match_players.amount_paid", sql: "alter table match_players add column if not exists amount_paid numeric(10,2)" },
  { name: "match_players.paid_date", sql: "alter table match_players add column if not exists paid_date date" },
  { name: "match_players.paid_by", sql: "alter table match_players add column if not exists paid_by varchar(10)" },
  { name: "match_players.paid_marked_at", sql: "alter table match_players add column if not exists paid_marked_at timestamptz" },
  {
    name: "notification_log",
    sql: `create table if not exists notification_log (member_id int not null references members(id) on delete cascade,
          kind varchar(20) not null, ref int not null, day date not null, primary key (member_id, kind, ref, day))`,
  },
  // Admin > Activity: who uses the app, and the problems they hit (lib/activity.ts).
  {
    name: "app_usage",
    sql: `create table if not exists app_usage (member_id int not null references members(id) on delete cascade, day date not null,
          screen varchar(40) not null, views int not null default 1, last_at timestamptz not null default now(), primary key (member_id, day, screen))`,
  },
  { name: "ix_app_usage_day", sql: "create index if not exists ix_app_usage_day on app_usage (day)" },
  {
    name: "app_problems",
    sql: `create table if not exists app_problems (id serial primary key, fingerprint char(64) not null unique, kind varchar(12) not null,
          screen varchar(40) not null, message varchar(200) not null, stack text not null default '', status varchar(12) not null default 'open',
          first_at timestamptz not null default now(), last_at timestamptz not null default now(), reopened int not null default 0,
          fix_note text not null default '', fix_commit varchar(40) not null default '', decided_at timestamptz)`,
  },
  {
    name: "app_problem_hits",
    sql: `create table if not exists app_problem_hits (id serial primary key, problem_id int not null references app_problems(id) on delete cascade,
          member_id int references members(id) on delete set null, at timestamptz not null default now(), build varchar(64) not null default '',
          device varchar(10) not null default '')`,
  },
  { name: "ix_app_problem_hits_problem_id", sql: "create index if not exists ix_app_problem_hits_problem_id on app_problem_hits (problem_id)" },
  { name: "ix_app_problem_hits_member_id", sql: "create index if not exists ix_app_problem_hits_member_id on app_problem_hits (member_id)" },
];

/** Every table (names checked against this fixed list, never user input). */
export const LOCKED = [
  "teams", "players", "sessions", "session_players", "tournaments", "matches", "match_players", "settings",
  "login_attempts", "members", "reset_tokens", "audit_log", "push_subscriptions", "session_replies", "notification_log",
  "app_usage", "app_problems", "app_problem_hits",
];

async function ensureSchema(run: Q) {
  try {
    const have = new Set(
      (
        await run(
          `select tablename::text as n from pg_tables where schemaname = current_schema()
           union all select indexname::text from pg_indexes where schemaname = current_schema()
           union all select (table_name || '.' || column_name)::text from information_schema.columns where table_schema = current_schema()`,
        )
      ).map((r) => r.n as string),
    );
    for (const e of ENSURE) if (!have.has(e.name)) await run(e.sql);
    // Row-level security with no policies: nobody but the owner can read or change anything, so even if the
    // schema were ever switched on in Supabase's public web API, it would show nothing. The app connects as the tables' owner, so its own queries are not affected.
    const off = await run(
      `select c.relname::text as n from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = current_schema() and c.relkind = 'r' and not c.relrowsecurity and c.relname = any($1::text[])`,
      [LOCKED],
    );
    for (const r of off) await run(`alter table "${r.n as string}" enable row level security`);
  } catch (e) {
    console.error("ensureSchema failed:", (e as Error).message);
  }
}

const g = globalThis as unknown as { __nmdb?: Promise<DB> };
function db(): Promise<DB> {
  g.__nmdb ??= make().catch((e) => {
    g.__nmdb = undefined;
    throw e;
  });
  return g.__nmdb;
}

/*
 * Stale connections. Vercel freezes the app between visits; when it wakes, a pooled connection the
 * database side has already closed can look alive, and a query sent on it just hangs. So every query
 * gets a time limit. On a timeout or a dropped connection the pool is thrown away (the next query
 * opens a fresh one). Reads are then retried once; writes are not, so nothing is ever saved twice.
 */
const READ_MS = 8_000;
const TX_MS = 15_000;
const CONN_CODES = new Set(["CONNECTION_CLOSED", "CONNECTION_ENDED", "CONNECTION_DESTROYED", "CONNECT_TIMEOUT", "ECONNRESET", "EPIPE", "ETIMEDOUT"]);

class DbTimeout extends Error {
  code = "DB_TIMEOUT";
}
function limit<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<never>((_, no) => (t = setTimeout(() => no(new DbTimeout("Database did not answer in time")), ms)))]).finally(() => clearTimeout(t));
}
const isConnProblem = (e: unknown) => e instanceof DbTimeout || CONN_CODES.has((e as { code?: string })?.code ?? "");
const isRead = (text: string) => /^\s*(select|with)\b/i.test(text) && !/\b(insert|update|delete)\b/i.test(text);

/** Throw away the pool a query failed on. If another query already replaced it, the new one is left alone. */
function reset(old: Promise<DB>) {
  if (g.__nmdb !== old) return;
  g.__nmdb = undefined;
  old.then((d) => d.close?.()).catch(() => {});
}

export async function q(text: string, params: unknown[] = []): Promise<Row[]> {
  const pool = db();
  try {
    return await (await pool).query(text, params);
  } catch (e) {
    if (!isConnProblem(e)) throw e;
    reset(pool);
    if (!isRead(text)) throw e;
    return (await db()).query(text, params);
  }
}

export async function tx<T>(fn: (q: Q) => Promise<T>): Promise<T> {
  const pool = db();
  try {
    return await (await pool).tx(fn);
  } catch (e) {
    if (isConnProblem(e)) reset(pool);
    throw e;
  }
}
