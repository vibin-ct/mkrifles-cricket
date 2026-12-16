import assert from "node:assert/strict";
import { X509Certificate } from "node:crypto";
import test from "node:test";
import { dbTls, SUPABASE_ROOT } from "../../lib/dbtls.ts";

test("the database's certificate is always checked; only a local database goes without", () => {
  const pooler = dbTls("postgresql://u.ref:p%40ss@aws-0-eu-central-1.pooler.supabase.com:6543/postgres");
  assert.deepEqual(pooler, { rejectUnauthorized: true, ca: SUPABASE_ROOT });
  assert.deepEqual(dbTls("postgresql://u:p@db.ref.supabase.co:5432/postgres"), { rejectUnauthorized: true, ca: SUPABASE_ROOT });
  assert.deepEqual(dbTls("postgresql://u:p@db.example.com/x"), { rejectUnauthorized: true });
  assert.deepEqual(dbTls("postgresql://u:p@pooler.supabase.com.evil.test/x"), { rejectUnauthorized: true });
  assert.equal(dbTls("postgresql://u:p@localhost:5432/x"), false);
});

test("the built-in root is Supabase's own and has years left", () => {
  const c = new X509Certificate(SUPABASE_ROOT);
  assert.match(c.subject, /Supabase Root 2021 CA/);
  assert.equal(c.fingerprint256, "80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA");
  assert.ok(Date.parse(c.validTo) - Date.now() > 90 * 864e5, "replace it before it runs out");
});
