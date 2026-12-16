import assert from "node:assert/strict";
import test from "node:test";
import { tidyClub } from "../../lib/format.ts";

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
