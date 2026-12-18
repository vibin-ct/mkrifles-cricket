// Functional tests: the club's real workflows, end to end, through the running app.
import { test } from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { BASE, Browser, isLocked, staff } from "./client.mjs";

const T1 = 1; // "1st XI" from the demo seed
const TOUR = 1; // "Beds League"

/** The cells of sheet n in an .xlsx file, row by row, read from the zip itself. */
function sheetRows(b, n) {
  const at = b.indexOf(`xl/worksheets/sheet${n}.xml`);
  const size = b.readUInt32LE(at - 12);
  const xml = zlib.inflateRawSync(b.subarray(at + `xl/worksheets/sheet${n}.xml`.length, at + `xl/worksheets/sheet${n}.xml`.length + size)).toString();
  return [...xml.matchAll(/<row [^>]*>(.*?)<\/row>/gs)].map((r) => [...r[1].matchAll(/<c [^>]*>.*?(?:<v>|<t [^>]*>)(.*?)<\/(?:v|t)>/gs)].map((c) => c[1]));
}

test("open pages load for everyone (Team needs no password)", async () => {
  const b = new Browser();
  for (const [url, text] of [["/team", "Pick XI"], ["/team/appearances", "Games played"], ["/team/xi", "1st XI"]]) {
    const r = await b.html(url);
    assert.equal(r.status, 200, url);
    assert.ok(r.body.includes(text), `${url} should show "${text}"`);
  }
  assert.equal((await b.get("/")).status, 307);
});

test("Nets and Admin ask for their password", async () => {
  const b = new Browser();
  for (const [url, area] of [["/nets", "nets"], ["/nets/dashboard", "nets"], ["/nets/attendance", "nets"], ["/admin", "admin"]]) {
    assert.ok(isLocked(await b.html(url), area), url);
  }
});

test("wrong password is refused, right password unlocks", async () => {
  const b = new Browser();
  const bad = await b.unlock("nets", "nope");
  assert.equal(bad.err, "Wrong password.");
  assert.ok(isLocked(await b.html("/nets"), "nets"));
  const ok = await b.unlock("nets");
  assert.equal(ok.status, 303);
  assert.equal(new URL(ok.location, BASE).pathname, "/");
  const r = await b.html("/nets");
  assert.equal(r.status, 200);
  assert.ok(r.body.includes("Sessions"));
});

test("staff pages all load once unlocked", async () => {
  const b = await staff();
  for (const url of ["/nets", "/nets/attendance", "/nets/dashboard", "/nets/dashboard?range=all", "/nets/session", "/admin", "/admin?tab=players", "/team", "/team/xi", "/team/appearances"]) {
    const r = await b.html(url);
    assert.equal(r.status, 200, url);
    assert.ok(!/Application error|Internal Server Error/.test(r.body), url);
  }
});

test("a nets session: create, mark attendance and payment, export, delete", async () => {
  const b = await staff();
  const players = [...(await b.html(`/nets/session?team=${T1}`)).body.matchAll(/value="(\d+)"/g)].map((m) => Number(m[1])).slice(0, 3);
  const created = await b.call("saveSession", [{ team_id: T1, session_date: "2026-11-20", venue: "Test nets", fee: 6, notes: "e2e", start_time: "19:00", end_time: "21:00", players: [1, 2, 3] }], { page: "/nets/session" });
  assert.equal(created.status, 200);
  assert.equal(created.value?.ok, true, created.text.slice(0, 300));
  const sid = created.value.id;

  const dup = await b.call("saveSession", [{ team_id: T1, session_date: "2026-11-20", venue: "Test nets", fee: 6, notes: "", start_time: "19:00", end_time: "21:00", players: [1] }], { page: "/nets/session" });
  assert.match(dup.value?.error ?? "", /already exists/);

  // Times are required, the end after the start, and both show on the Nets list.
  const base = { team_id: T1, session_date: "2026-11-21", venue: "Timed nets", fee: 6, notes: "", players: [] };
  for (const [start_time, end_time, msg] of [["", "", /From and To/], ["19:00", "", /From and To/], ["21:00", "19:00", /after/], ["7pm", "21:00", /times again/], ["25:00", "26:00", /times again/]])
    assert.match((await b.call("saveSession", [{ ...base, start_time, end_time }], { page: "/nets/session" })).value?.error ?? "", msg, `${start_time}-${end_time}`);
  assert.match((await b.html(`/nets?team=${T1}`)).body, /7pm – 9pm · 3 players/);
  // Changing the time of an upcoming session is flagged (and sent to players' phones); other edits aren't.
  const later = await b.call("saveSession", [{ ...base, session_date: "2099-01-03", start_time: "18:00", end_time: "20:00" }], { page: "/nets/session" });
  const edit = (x) => b.call("saveSession", [{ ...base, id: later.value.id, session_date: "2099-01-03", start_time: "18:00", end_time: "20:00", ...x }], { page: "/nets/session" });
  assert.equal((await edit({ notes: "bring pads" })).value?.moved, false);
  assert.equal((await edit({ start_time: "18:30", end_time: "20:30" })).value?.moved, true);
  const form = (await b.html(`/nets/session?id=${later.value.id}`)).body;
  assert.match(form, /aria-label="From hour"[\s\S]*?<option value="18" selected=""/);
  assert.match(form, /aria-label="From minutes"[\s\S]*?<option value="30" selected=""/);
  await b.form("deleteSession", { id: later.value.id, team: T1 }, { page: "/nets/attendance" });

  const page = await b.html(`/nets/attendance?team=${T1}&s=${sid}`);
  assert.equal(page.status, 200);
  const rowIds = [...page.body.matchAll(/\\"id\\":(\d+),\\"name\\":\\"[^\\]*\\",\\"attended\\"/g)].map((m) => Number(m[1]));
  assert.equal(rowIds.length, 3, "three players in the session");

  // Player 1 came and paid (no amount = the fee), player 2 came and paid £2, player 3 didn't come.
  const save = await b.call("saveAttendance", [sid, [
    { id: rowIds[0], attended: true, paid: true, amount: null, paid_date: null },
    { id: rowIds[1], attended: true, paid: false, amount: 2, paid_date: null },
    { id: rowIds[2], attended: false, paid: false, amount: null, paid_date: null },
  ]], { page: "/nets/attendance" });
  assert.deepEqual(save.value, { ok: true, changed: 2 });
  const again = await b.call("saveAttendance", [sid, [{ id: rowIds[0], attended: true, paid: true, amount: 6, paid_date: null }]], { page: "/nets/attendance" });
  assert.equal(again.value?.changed, 0, "saving the same values changes nothing");

  const xlsx = await b.get(`/api/export/${sid}`);
  assert.equal(xlsx.status, 200);
  assert.match(xlsx.headers.get("content-disposition"), /Nets_2026-11-20_Test-nets\.xlsx/);
  const file = Buffer.from(await xlsx.arrayBuffer());
  const info = Object.fromEntries(sheetRows(file, 1));
  assert.equal(info["Attended"], "2");
  assert.equal(info["Expected (£)"], "12");
  assert.equal(info["Collected (£)"], "8");
  assert.equal(info["Outstanding (£)"], "4");
  assert.deepEqual(sheetRows(file, 2)[0], ["Player", "Attended", "Paid", "Amount paid (£)", "Paid on", "Outstanding (£)", "Status"]);

  // Someone who wasn't picked turned up.
  const add = await b.call("addSessionPlayers", [sid, [players[0] || 4, 5]], { page: "/nets/attendance" });
  assert.equal(add.value?.ok, true);
  const addAgain = await b.call("addSessionPlayers", [sid, [5]], { page: "/nets/attendance" });
  assert.match(addAgain.value?.error ?? "", /Already/);

  const del = await b.form("deleteSession", { id: sid, team: T1 }, { page: "/nets/attendance" });
  assert.equal(del.msg, "Session deleted");
  assert.equal((await b.get(`/api/export/${sid}`)).status, 404);
});

test("a match day: create, pick the XI, edit, delete", async () => {
  const b = new Browser(); // captains don't need a password
  const made = await b.form("createMatch", { tournament_id: TOUR, team_id: T1, match_date: "2026-12-30", opponent: "E2E Town", venue: "Home ground", home_away: "Away" }, { page: "/team" });
  assert.equal(made.status, 303, JSON.stringify(made));
  const mid = Number(new URL(made.location, BASE).searchParams.get("m"));
  assert.ok(mid > 0);
  const same = await b.form("createMatch", { tournament_id: TOUR, team_id: T1, match_date: "2026-12-30", opponent: "E2E Town" }, { page: "/team" });
  assert.equal(same.err, "That match day already exists.");

  const xi = Array.from({ length: 11 }, (_, i) => i + 1);
  const saved = await b.call("saveXI", [mid, xi], { page: "/team/xi" });
  assert.deepEqual(saved.value, { ok: true, notified: 0 });
  const page = await b.html(`/team/xi?t=${TOUR}&team=${T1}&m=${mid}`);
  assert.ok(page.body.includes("E2E Town"));

  const upd = await b.form("updateMatch", { id: mid, t: TOUR, team: T1, match_date: "2026-12-31", opponent: "E2E City", venue: "", home_away: "Home", back: `/team/xi?t=${TOUR}&team=${T1}&m=${mid}` }, { page: "/team/xi" });
  assert.equal(upd.msg, "Match day vs E2E City updated");
  assert.equal(new URL(upd.location, BASE).pathname, "/team/xi");

  const apps = await b.html(`/team/appearances?t=${TOUR}&team=${T1}`);
  assert.equal(apps.status, 200);

  const del = await b.form("deleteMatch", { id: mid, t: TOUR, team: T1 }, { page: "/team/xi" });
  assert.equal(del.msg, "Match day deleted");
  assert.ok(!(await b.html(`/team?t=${TOUR}&team=${T1}`)).body.includes("E2E City"));
});

test("admin: teams, players, tournaments", async () => {
  const b = await staff();
  const name = `E2E Team ${Date.now()}`;
  assert.equal((await b.form("addTeam", { name }, { page: "/admin" })).msg, "Team added");
  assert.equal((await b.form("addTeam", { name }, { page: "/admin" })).err, "That team already exists.");
  assert.equal((await b.form("addTeam", { name: "  " }, { page: "/admin" })).err, "Enter a team name.");
  const tid = Number((await b.html("/admin?tab=teams")).body.match(new RegExp(`name="id" value="(\\d+)"[^>]*>(?:(?!</form>).)*?${name}`, "s"))?.[1] ?? 0)
    || Number([...(await b.html("/admin?tab=teams")).body.matchAll(/name="id" value="(\d+)"/g)].map((m) => Number(m[1])).sort((x, y) => y - x)[0]);

  const add = await b.form("addPlayer", { team_id: tid, name: "E2E Player", contact: "07700900123", role: "bat" }, { page: "/admin" });
  assert.equal(add.msg, "Added E2E Player");
  assert.equal((await b.form("addPlayer", { team_id: tid, name: "E2E Player" }, { page: "/admin" })).err, "A player with that name is already in this team.");

  // A team is locked against removal until an admin unlocks it.
  assert.match((await b.form("deleteTeam", { id: tid }, { page: "/admin" })).err ?? "", /locked/);

  const t = await b.form("addTournament", { name: `E2E Cup ${Date.now()}`, season: "2027" }, { page: "/admin" });
  assert.equal(t.msg, "Tournament added");
});

test("version endpoint answers and is never cached", async () => {
  const r = await fetch(`${BASE}/api/version`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.ok("v" in (await r.json()));
});
