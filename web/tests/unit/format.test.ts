import assert from "node:assert/strict";
import test from "node:test";
import { dayLabel, dd, mon, money, shortDate, tidyClub } from "../../lib/format.ts";

test("hand-made date and money labels match the standard en-GB ones, every day for 4 years", () => {
  const std = (s: string, o: Intl.DateTimeFormatOptions) => new Date(`${s}T12:00:00Z`).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
  for (let i = 0; i < 1461; i++) {
    const s = new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
    assert.equal(dayLabel(s), std(s, { weekday: "short", day: "2-digit", month: "short", year: "numeric" }));
    assert.equal(shortDate(s), std(s, { day: "numeric", month: "short" }));
    assert.equal(mon(s), std(s, { month: "short" }));
    assert.equal(dd(s), std(s, { day: "2-digit" }));
  }
  assert.equal(shortDate(null), "—");
  for (const [n, t] of [[0, "£0.00"], [7.5, "£7.50"], [1234.567, "£1,234.57"], [NaN, "£0.00"]] as const) assert.equal(money(n), t);
});

test("club names get proper casing without changing what a captain typed on purpose", () => {
  const cases: [string, string][] = [
    ["Bedford cc", "Bedford CC"],
    ["bedford town cc", "Bedford Town CC"],
    ["st albans Cc", "st albans CC"], // typed with its own capitals: only CC is put right
    ["isle of wight xi", "Isle of Wight XI"],
    ["McKenzie CC", "McKenzie CC"],
    ["E2E Town", "E2E Town"],
    ["Accrington", "Accrington"],
    ["<b>x</b>", "<b>x</b>"],
    ["", ""],
  ];
  for (const [a, b] of cases) assert.equal(tidyClub(a), b);
});
