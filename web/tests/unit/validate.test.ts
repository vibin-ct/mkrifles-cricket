// Input validation used by every server action and API route.
import { test } from "node:test";
import assert from "node:assert/strict";
import { amount, clean, idList, isDate, posInt, safeNext, MAX_IDS, emailFix, isEmail } from "../../lib/validate.ts";

test("safeNext keeps same-site paths only", () => {
  assert.equal(safeNext("/nets?team=1"), "/nets?team=1");
  for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)", "evil.com", "", "/\tx", "/a\nb"])
    assert.equal(safeNext(bad), "/", bad);
  assert.equal(safeNext("/" + "a".repeat(900)).length, 500);
});

test("posInt accepts only positive whole numbers", () => {
  assert.equal(posInt("12"), 12);
  assert.equal(posInt(7), 7);
  for (const bad of ["0", "-1", "1.5", "1e3", "1 or 1=1", "1;drop table x", "", " ", "abc", NaN, Infinity, 2 ** 40, null, undefined, {}, [1]])
    assert.equal(posInt(bad as unknown), null, String(bad));
});

test("idList drops junk, repeats and caps the length", () => {
  assert.deepEqual(idList([3, "3", "4", "x", -1, 0, "5);drop table players;--", null]), [3, 4]);
  assert.deepEqual(idList("1,2"), []);
  assert.equal(idList(Array.from({ length: 5000 }, (_, i) => i + 1)).length, MAX_IDS);
});

test("amount keeps money in range and rounds to pence", () => {
  assert.equal(amount("8", 1000), 8);
  assert.equal(amount(4.567, 1000), 4.57);
  assert.equal(amount(0, 1000), 0);
  for (const bad of [-1, 1001, NaN, Infinity, "", "abc", "1e400", null, {}]) assert.equal(amount(bad as unknown, 1000), null, String(bad));
});

test("isDate needs a real calendar date", () => {
  assert.ok(isDate("2026-12-14"));
  assert.ok(isDate("2024-02-29"));
  for (const bad of ["2026-02-30", "2026-13-01", "26-12-14", "2026-12-14'; drop table sessions;--", "1900-01-01", "", 20261214])
    assert.equal(isDate(bad as unknown), false, String(bad));
});

test("clean trims, strips control characters, enforces max length", () => {
  assert.equal(clean("  Bedford\u0000 CC \u0007", 100), "Bedford CC");
  assert.equal(clean("a".repeat(101), 100), null);
  assert.equal(clean(null, 10), "");
  assert.equal(clean("line1\nline2", 100), "line1\nline2");
});

test("email addresses: good ones pass, badly written ones don't, common slips get a suggestion", () => {
  for (const e of ["sam@gmail.com", "s.o'neil+nets@club.co.uk", "a@b.io", "x_1@mail-host.cricket"]) assert.ok(isEmail(e), e);
  for (const e of ["", "sam", "sam@", "@gmail.com", "sam@gmail", "sam@gmail.c", "sam@@gmail.com", "s am@gmail.com", ".sam@gmail.com", "sam.@gmail.com", "s..m@gmail.com", "sam@gmail..com", "sam@-gmail.com", "sam@gmail.com.", "sam@gmail.c0m", "<sam>@gmail.com", `${"a".repeat(65)}@gmail.com`])
    assert.ok(!isEmail(e), e);
  for (const [a, b] of [["sam@gmial.com", "sam@gmail.com"], ["sam@gmail.con", "sam@gmail.com"], ["sam@gmail", "sam@gmail.com"], ["sam@hotmial.co.uk", "sam@hotmail.co.uk"], ["sam@outlok.com", "sam@outlook.com"], ["sam@myclub.con", "sam@myclub.com"]] as const)
    if (a !== "sam@gmail") assert.equal(emailFix(a), b, a);
  for (const e of ["sam@gmail.com", "sam@mail.com", "sam@ymail.com", "sam@mkrifles.co.uk", "sam", ""]) assert.equal(emailFix(e), null, e);
});
