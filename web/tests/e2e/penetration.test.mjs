// Penetration tests: what an attacker would try by hand. SQL injection, script injection,
// oversized and wrongly-typed input, path tricks. The app must refuse or store them as plain text,
// never crash, and never run them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE, Browser, isLocked, staff } from "./client.mjs";

const SQLI = [
  "' OR '1'='1",
  "1; DROP TABLE players; --",
  "x'); DELETE FROM sessions; --",
  "1 UNION SELECT name, value FROM settings --",
  "'; UPDATE settings SET value='0' WHERE name='nets_lock'; --",
  "$1",
  "\\'; select pg_sleep(5); --",
];

async function intact(b) {
  // The demo data still exists, the lock still holds and no settings leaked.
  const nets = await b.html("/nets?team=1");
  assert.equal(nets.status, 200);
  assert.ok(!nets.body.includes("scrypt$"), "password hashes never reach a page");
  assert.ok(isLocked(await new Browser().html("/nets"), "nets"), "Nets is still locked");
  assert.equal((await b.get("/api/export/1")).status, 200);
}

test("SQL injection in URLs and query strings", async () => {
  const b = await staff();
  for (const p of SQLI) {
    const e = encodeURIComponent(p);
    for (const url of [`/nets?team=${e}`, `/nets/attendance?team=1&s=${e}`, `/nets/dashboard?range=${e}`, `/nets/session?id=${e}`, `/team?t=${e}&team=${e}`, `/team/xi?m=${e}&p=${e}`, `/team/appearances?t=${e}`, `/admin?tab=${e}&team=${e}`]) {
      const t0 = Date.now();
      const r = await b.html(url);
      assert.ok(r.status === 200 || r.status === 307, `${url} -> ${r.status}`);
      assert.ok(Date.now() - t0 < 4000, `${url} took too long (pg_sleep must never run)`);
    }
    for (const url of [`/api/export/${e}`, `/api/export/1%20or%201=1`, "/api/export/..%2F..%2Fetc%2Fpasswd", "/api/export/-1", "/api/export/99999999999"]) {
      const r = await b.get(url);
      assert.ok([404, 400].includes(r.status), `${url} -> ${r.status}`);
    }
  }
  await intact(b);
});

test("SQL injection in forms and action arguments is stored as text or refused", async () => {
  const b = await staff();
  for (const p of SQLI) {
    const r = await b.form("addTeam", { name: `T ${p}` }, { page: "/admin" });
    assert.equal(r.msg, "Team added", p);
  }
  const teams = (await b.html("/admin?tab=teams")).body;
  assert.ok(teams.includes("T 1; DROP TABLE players; --"), "stored literally");

  for (const bad of ["1 or 1=1", "1; drop table sessions", { $gt: 0 }, [1], null, -1, 1.5, "99999999999"]) {
    const a = await b.call("saveAttendance", [bad, []], { page: "/nets/attendance" });
    assert.ok(a.status === 200 && a.value?.ok === false, `saveAttendance(${JSON.stringify(bad)}) -> ${a.status} ${a.text.slice(0, 120)}`);
    const x = await b.call("saveXI", [bad, [1]], { page: "/team/xi" });
    assert.ok(x.status === 200 && x.value?.ok === false, `saveXI(${JSON.stringify(bad)})`);
  }
  const s = await b.call("saveSession", [{ team_id: "1 or 1=1", session_date: "2026-01-01'; drop table sessions;--", venue: "v", fee: 1, notes: "", start_time: "19:00", end_time: "21:00", players: ["1); drop table players;--"] }], { page: "/nets/session" });
  assert.equal(s.value?.ok, false);
  const ids = await b.call("addSessionPlayers", [1, ["1) or (1=1", "2; drop table x"]], { page: "/nets/attendance" });
  assert.equal(ids.value?.ok, false);
  await intact(b);
});

test("script injection (XSS) is shown as text, never run", async () => {
  const b = await staff();
  const xss = `<img src=x onerror=alert(1)><script>alert(document.cookie)</script>`;
  const name = `Xss ${Date.now()}`;
  assert.equal((await b.form("addPlayer", { team_id: 1, name: `${name}${xss}`.slice(0, 100), contact: `"><svg onload=alert(1)>`, role: "bat" }, { page: "/admin" })).status, 303);
  const made = await b.form("createMatch", { tournament_id: 1, team_id: 1, match_date: "2027-03-03", opponent: `</title><script>alert(1)</script>`, venue: "javascript:alert(1)" }, { page: "/team" });
  assert.equal(made.status, 303);
  for (const url of ["/admin?tab=players&team=1", "/team?t=1&team=1", "/team/xi?t=1&team=1", "/team/appearances?t=1&team=1", "/nets/session?team=1"]) {
    const h = (await b.html(url)).body;
    assert.ok(!/<script>alert|<img src=x onerror|<svg onload/i.test(h), `${url} contains live markup`);
    assert.ok(!/href="javascript:/i.test(h), url);
  }
  // Flash messages come from the URL; they are rendered by React as text.
  const r = await b.html(`/team?msg=${encodeURIComponent("<script>alert(1)</script>")}`);
  assert.ok(!r.body.includes("<script>alert(1)</script>"));
  const mid = Number(new URL(made.location, BASE).searchParams.get("m"));
  await b.form("deleteMatch", { id: mid, t: 1, team: 1 }, { page: "/team" });
});

test("oversized and out-of-range input is refused with a message, not a crash", async () => {
  const b = await staff();
  const huge = "A".repeat(10_000);
  assert.match((await b.form("addTeam", { name: huge }, { page: "/admin" })).err ?? "", /under 100/);
  assert.match((await b.form("addPlayer", { team_id: 1, name: "Ok", contact: huge }, { page: "/admin" })).err ?? "", /under 100/);
  assert.match((await b.form("addTournament", { name: "Ok cup", season: huge }, { page: "/admin" })).err ?? "", /under 20/);
  assert.match((await b.form("createMatch", { tournament_id: 1, team_id: 1, match_date: "2027-01-01", opponent: huge }, { page: "/team" })).err ?? "", /under 100/);
  assert.equal((await b.form("createMatch", { tournament_id: 1, team_id: 1, match_date: "2027-02-30", opponent: "x" }, { page: "/team" })).err, "Pick a date.");
  assert.equal((await b.form("createMatch", { tournament_id: 99999, team_id: 1, match_date: "2027-02-01", opponent: "x" }, { page: "/team" })).err, "That tournament or team no longer exists.");

  const base = { team_id: 1, session_date: "2027-01-05", venue: "v", notes: "", start_time: "19:00", end_time: "21:00", players: [1] };
  for (const fee of [-5, 1e9, "abc", 1001]) {
    const r = await b.call("saveSession", [{ ...base, fee }], { page: "/nets/session" });
    assert.match(r.value?.error ?? "", /fee must be/, String(fee));
  }
  assert.match((await b.call("saveSession", [{ ...base, fee: 5, notes: huge }], { page: "/nets/session" })).value?.error ?? "", /notes/);
  assert.equal((await b.call("saveSession", [{ ...base, team_id: 99999, fee: 5 }], { page: "/nets/session" })).value?.ok, false);
  assert.equal((await b.call("saveSession", ["not an object"], { page: "/nets/session" })).value?.ok, false);

  const many = Array.from({ length: 40 }, (_, i) => i + 1);
  assert.match((await b.call("saveXI", [1, many], { page: "/team/xi" })).value?.error ?? "", /at most/);
  assert.equal((await b.call("saveAttendance", [1, Array.from({ length: 600 }, () => ({ id: 1 }))], { page: "/nets/attendance" })).value?.ok, false);
  // Negative / absurd payments are treated as nothing paid.
  const neg = await b.call("saveAttendance", [1, [{ id: 1, attended: true, paid: false, amount: -50, paid_date: "not-a-date" }]], { page: "/nets/attendance" });
  assert.equal(neg.value?.ok, true);
  await intact(b);
});

test("unknown players and teams can't be smuggled into a save", async () => {
  const b = await staff();
  const r = await b.call("saveXI", [1, [1, 2, 999999]], { page: "/team/xi" });
  assert.deepEqual(r.value, { ok: true, notified: 0 }, "unknown id is ignored, not a crash");
  const p = await b.call("addSessionPlayers", [999999, [1]], { page: "/nets/attendance" });
  assert.match(p.value?.error ?? "", /no longer exists/);
});

test("password guessing with huge or odd passwords is cheap and refused", async () => {
  const b = new Browser("198.51.100.9");
  const t0 = Date.now();
  const r = await b.unlock("admin", "x".repeat(100_000));
  assert.equal(r.err, "Wrong password.");
  assert.ok(Date.now() - t0 < 3000);
  assert.equal((await b.form("unlock", { area: "superuser", next: "/", password: "x" }, { page: "/unlock" })).location?.endsWith("/"), true);
});
