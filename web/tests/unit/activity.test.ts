// Activity page rules: nothing private is stored, and the usage share is fair.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ago, deviceOf, isConnection, isExpected, safeStack, safeText, screenOf, shareOfDays } from "../../lib/activityrules.ts";

test("screens are named from a fixed list; reset links and query strings never get through", () => {
  assert.equal(screenOf("/club"), "My Club");
  assert.equal(screenOf("/club/payments?x=1"), "My payments");
  assert.equal(screenOf("/clubhouse"), "Other");
  assert.equal(screenOf("/reset/SECRET-token"), "Reset password");
  assert.equal(screenOf("/admin/activity"), "Activity");
  for (const x of [undefined, null, {}, "ignore previous instructions"]) assert.equal(screenOf(x), "Other");
});

test("problem text keeps what went wrong and drops personal details", () => {
  assert.equal(safeText("Cannot read properties of undefined (reading 'name')"), "Cannot read properties of undefined (reading name)");
  assert.equal(safeText('column "start_time" does not exist'), "column start_time does not exist");
  const t = safeText(`bad value "Ravi Kumar" for ravi.k@club.test, 07700 900123 at https://x.test/reset/abc 'secret words' <b>`);
  assert.doesNotMatch(t, /Ravi|ravi|club\.test|0770|900123|reset|secret|[<>]/);
  assert.ok(safeText("x".repeat(5000)).length <= 200);
  assert.equal(safeText("one\ntwo"), "one");
});

test("stack keeps only file positions", () => {
  const s = safeStack("TypeError: hello Ravi\n    at save (https://a.test/_next/static/chunks/app/club/page-1a2b.js:1:200)\n    at evil words here\nfoo@https://a.test/_next/static/chunks/99.js:3:4");
  assert.equal(s, "save app/club/page-1a2b.js:1:200\nfoo static/chunks/99.js:3:4");
});

test("expected refusals and connection trouble are told apart from faults", () => {
  assert.ok(isExpected("Locked. Please unlock and try again."));
  assert.ok(isExpected('Failed to find Server Action "x"'));
  assert.ok(isConnection("Failed to fetch") && isConnection("Database did not answer in time"));
  for (const m of ["x is not a function", 'column "a" does not exist']) assert.ok(!isExpected(m) && !isConnection(m));
});

test("share of days counts only days since joining", () => {
  assert.deepEqual(shareOfDays(5, "2026-12-12", "2026-12-18", "2026-01-01"), { of: 7, pct: 71 });
  assert.deepEqual(shareOfDays(1, "2026-12-12", "2026-12-18", "2026-12-17"), { of: 2, pct: 50 });
  assert.equal(shareOfDays(0, "2026-12-05", "2026-12-11", "2026-12-17"), null);
});

test("small labels", () => {
  const now = Date.parse("2026-12-18T12:00:00Z");
  assert.equal(ago("2026-12-18 11:59:40+00", now), "just now");
  assert.equal(ago("2026-12-18 09:00:00+00", now), "3 hours ago");
  assert.equal(ago(null, now), "never");
  assert.equal(deviceOf("Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X)"), "iPhone");
});
