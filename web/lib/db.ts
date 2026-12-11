import "server-only";
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Row = Record<string, any>;
export type Q = (text: string, params?: unknown[]) => Promise<Row[]>;
type DB = { query: Q; tx: <T>(fn: (q: Q) => Promise<T>) => Promise<T> };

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
    return { query: wrap(pg), tx: (fn) => pg.transaction((t: any) => fn(wrap(t))) as any };
  }
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  // prepare:false works with Supabase's transaction pooler; small pool, quickly released, for serverless.
  const sql = postgres(transactionPooler(url), {
    ssl: local ? false : "require",
    prepare: false,
    max: 2,
    idle_timeout: 10,
    max_lifetime: 60 * 5,
    connect_timeout: 10,
  });
  const wrap = (c: any): Q => async (t, p = []) => Array.from(await c.unsafe(t, arrayParams(p) as any[])) as Row[];
  return { query: wrap(sql), tx: (fn) => sql.begin((t: any) => fn(wrap(t))) as any };
}

const g = globalThis as unknown as { __nmdb?: Promise<DB> };
function db(): Promise<DB> {
  g.__nmdb ??= make().catch((e) => {
    g.__nmdb = undefined;
    throw e;
  });
  return g.__nmdb;
}

export async function q(text: string, params: unknown[] = []): Promise<Row[]> {
  return (await db()).query(text, params);
}

export async function tx<T>(fn: (q: Q) => Promise<T>): Promise<T> {
  return (await db()).tx(fn);
}
