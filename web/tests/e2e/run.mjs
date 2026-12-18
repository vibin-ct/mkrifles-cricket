// Runs the whole test suite: unit tests, then a production build of the app on a throwaway local
// database (PGlite in ./.testdb, never the real Supabase database) for the end-to-end tests.
//   npm test              (builds first)
//   npm test -- --no-build
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { addBulk } from "./bulk.mjs";
import { PW } from "./client.mjs";

// TEST_PORT gives a run its own server and database, so several can go side by side (with --no-build).
const PORT = Number(process.env.TEST_PORT) || 3210;
const NAME = PORT === 3210 ? ".testdb" : `.testdb-${PORT}`;
const DIR = path.resolve(NAME);
const node = process.execPath;
const run = (args, env = {}) => spawnSync(node, args, { stdio: "inherit", env: { ...process.env, ...env } }).status ?? 1;

let failed = run(["--test", "tests/unit/"]);

if (!process.argv.includes("--no-build")) {
  fs.rmSync(".next", { recursive: true, force: true });
  if (run([path.resolve("node_modules/next/dist/bin/next"), "build"])) process.exit(1);
}

// Fresh test database: the demo club plus a large one for performance tests.
if (run(["scripts/seed-local.mjs", DIR])) process.exit(1);
const db = new PGlite(DIR);
await db.waitReady;
await addBulk(db);
await db.close();

const env = {
  ...process.env,
  NODE_ENV: "production",
  DATABASE_URL: `pglite:${DIR}`,
  SESSION_SECRET: "test-only-secret-0123456789abcdef",
  // Test-only notification keys (no real phone is ever subscribed with them).
  VAPID_PUBLIC_KEY: "BO9AfJ_kC_M9t5Flscwf8_ln-ShJ7qzetiABwm9-RlwVljOAcN72m9TTi9ZYcTxhVXBLNDsmA56hXVK4KZuoQ7w",
  VAPID_PRIVATE_KEY: "-Wtd-MHXwutjpA8BG0CL3x7AByNDf_JArLOYdDKjb7w",
  CRON_SECRET: "test-only-cron-secret-0123456789",
  AGENT_KEY: "test-only-agent-key-0123456789abcdef",
  NETS_PASSWORD: PW.nets,
  ADMIN_PASSWORD: PW.admin,
  APP_PASSWORD: "",
  PORT: String(PORT),
};
const server = spawn(node, [path.resolve("node_modules/next/dist/bin/next"), "start", "-p", String(PORT)], { env, stdio: ["ignore", "pipe", "pipe"] });
const log = [];
server.stdout.on("data", (d) => log.push(String(d)));
server.stderr.on("data", (d) => log.push(String(d)));
try {
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`http://localhost:${PORT}/api/version`)).ok) break;
    } catch {}
    if (i > 120) throw new Error("server did not start:\n" + log.join(""));
    await new Promise((r) => setTimeout(r, 500));
  }
  // database.test.mjs first (in-memory, no server), then the HTTP suites one file at a time (shared database).
  const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  failed |= run(["--test", "--test-concurrency=1", ...(only.length ? only : ["tests/e2e/"])], { TEST_BASE: `http://localhost:${PORT}` });
} finally {
  server.kill();
  fs.writeFileSync(path.resolve(`${NAME}.log`), log.join(""));
}
// Server errors that tests expected (refused actions) are fine; crashes are not.
if (/FATAL|Unhandled|out of memory/i.test(log.join(""))) {
  console.error("Server log shows a crash, see the .testdb log");
  failed = 1;
}
process.exit(failed ? 1 : 0);
