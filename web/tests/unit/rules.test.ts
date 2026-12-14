// Money and status rules shared by every screen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ABSENT, ABSENT_PAID, calc, NO_FEE, PAID, PART, PENDING, UPCOMING, type RawRow } from "../../lib/rules.ts";

const row = (o: Partial<RawRow>): RawRow => ({
  id: 1, session_id: 1, team_id: 1, team: "A", session_date: "2026-01-01", venue: "", fee: 8,
  player_id: 1, player: "P", attended: true, paid: false, amount_paid: 0, paid_date: null, ...o,
});

test("only players who attended owe the fee", () => {
  assert.deepEqual([calc(row({})).status, calc(row({})).outstanding], [PENDING, 8]);
  assert.equal(calc(row({ attended: false })).outstanding, 0);
  assert.equal(calc(row({ attended: false })).status, ABSENT);
  assert.equal(calc(row({ attended: false, amount_paid: 8 })).status, ABSENT_PAID);
});

test("part paid, paid, free and upcoming", () => {
  const p = calc(row({ amount_paid: 3 }));
  assert.deepEqual([p.status, p.outstanding], [PART, 5]);
  assert.equal(calc(row({ paid: true })).status, PAID);
  assert.equal(calc(row({ fee: 0 })).status, NO_FEE);
  assert.equal(calc(row({ attended: false, session_date: "2999-01-01" }), "2026-01-01").status, UPCOMING);
});

test("bad numbers from the database never become NaN", () => {
  const r = calc(row({ fee: null as never, amount_paid: undefined as never }));
  assert.equal(r.outstanding, 0);
  assert.equal(r.expected, 0);
});
