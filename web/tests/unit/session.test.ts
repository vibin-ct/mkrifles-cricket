// Signed sign-in cookie: tampering, expiry, odd shapes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fresh, IDLE_MS, read, sign } from "../../lib/session.ts";

test("a signed cookie reads back", async () => {
  const s = { app: 1, nets: Date.now(), g: { nets: "abc" } };
  assert.deepEqual(await read(await sign(s)), s);
});

test("any change to the cookie makes it worthless", async () => {
  const v = await sign({ admin: Date.now() });
  const [body, sig] = v.split(".");
  const forged = Buffer.from(JSON.stringify({ admin: Date.now(), nets: Date.now() })).toString("base64url");
  for (const bad of [`${forged}.${sig}`, `${body}.${sig.slice(0, -2)}AA`, `${body}.`, `.${sig}`, body, "", "a.b.c", "%%%.%%%", "eyJ9.eyJ9"])
    assert.deepEqual(await read(bad), {}, bad);
});

test("fresh() drops idle, future-dated and malformed unlocks", () => {
  const now = Date.now();
  assert.deepEqual(fresh({ nets: now - IDLE_MS - 1, admin: now - 1000, app: 5 }, now), { admin: now - 1000, app: 5 });
  assert.deepEqual(fresh({ admin: now + 10 * 60_000 } as never, now), {}); // forged "far future" time
  assert.deepEqual(fresh({ nets: "1" as never, admin: {} as never }, now), {});
  assert.deepEqual(fresh({ nets: now, g: { nets: "x".repeat(65), admin: "y" } }, now), { nets: now });
});
