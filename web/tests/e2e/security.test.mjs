// Security tests: sign-in, cookies, locks on every write, redirects, cross-site requests, headers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTIONS, BASE, Browser, isLocked, PW, staff } from "./client.mjs";

test("security headers are sent on every page and API", async () => {
  for (const url of ["/team", "/unlock?area=nets", "/api/version", "/no-such-page"]) {
    const h = (await fetch(BASE + url, { redirect: "manual" })).headers;
    assert.equal(h.get("x-frame-options"), "DENY", url);
    assert.equal(h.get("x-content-type-options"), "nosniff", url);
    assert.equal(h.get("referrer-policy"), "same-origin", url);
    assert.match(h.get("strict-transport-security") ?? "", /max-age=\d{7,}/, url);
    const csp = h.get("content-security-policy") ?? "";
    for (const d of ["default-src 'self'", "frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'"]) assert.ok(csp.includes(d), `${url}: ${d}`);
    assert.ok(!csp.includes("unsafe-eval"), `${url}: no unsafe-eval in production`);
    assert.equal(h.get("x-powered-by"), null, url);
  }
});

test("only the site's own scripts run: every page has a fresh one-time code, and each inline script carries it", async () => {
  const seen = new Set();
  for (const url of ["/signin", "/signin", "/register", "/privacy", "/no-such-page"]) {
    const r = await fetch(BASE + url, { headers: { "x-nonce": "attacker-chosen" } });
    const csp = r.headers.get("content-security-policy") ?? "";
    const script = csp.split("; ").find((d) => d.startsWith("script-src ")) ?? "";
    assert.ok(!script.includes("unsafe-inline"), `${url}: no free-for-all inline scripts`);
    const nonce = /'nonce-([A-Za-z0-9+/=]{20,})'/.exec(script)?.[1];
    assert.ok(nonce && !seen.has(nonce), `${url}: new code each time`);
    seen.add(nonce);
    const tags = [...(await r.text()).matchAll(/<script\b([^>]*)>/g)].map((m) => m[1]);
    assert.ok(tags.length > 2, url);
    for (const t of tags) assert.ok(t.includes(`nonce="${nonce}"`) || /src="\/_next\/static\//.test(t), `${url}: <script${t}>`);
  }
});

test("the sign-in cookie is HttpOnly, Secure and SameSite=Lax", async () => {
  const b = new Browser();
  const fd = new FormData();
  fd.set(`$ACTION_ID_${ACTIONS.unlock}`, "");
  fd.set("area", "nets");
  fd.set("next", "/");
  fd.set("password", PW.nets);
  const r = await fetch(`${BASE}/unlock`, { method: "POST", body: fd, redirect: "manual", headers: { origin: BASE, "x-real-ip": b.ip } });
  const c = r.headers.getSetCookie().find((x) => x.startsWith("mkr_sess="));
  assert.ok(c, "cookie set");
  assert.match(c, /HttpOnly/i);
  assert.match(c, /Secure/i);
  assert.match(c, /SameSite=Lax/i);
  assert.match(c, /Path=\//);
});

test("every Nets and Admin write is refused without unlocking (even when sent by hand)", async () => {
  const b = new Browser();
  const calls = [
    ["saveSession", [{ team_id: 1, session_date: "2026-10-10", venue: "Hack", fee: 1, notes: "", start_time: "19:00", end_time: "21:00", players: [1] }]],
    ["saveAttendance", [1, [{ id: 1, attended: false, paid: false, amount: null, paid_date: null }]]],
    ["addSessionPlayers", [1, [10]]],
  ];
  for (const [name, args] of calls) {
    const r = await b.call(name, args);
    assert.ok(!/"ok":true/.test(r.text), name);
    assert.ok(r.status === 500 || /Locked/.test(r.text) || /"digest"/.test(r.text), `${name}: ${r.status} ${r.text.slice(0, 200)}`);
  }
  const forms = [
    ["deleteSession", { id: 1, team: 1 }],
    ["addTeam", { name: "Hacked" }],
    ["renameTeam", { id: 1, name: "Hacked" }],
    ["setTeamLock", { id: 1, lock: "0" }],
    ["deleteTeam", { id: 1 }],
    ["renameClub", { name: "Hacked" }],
    ["removeClubRow", {}],
    ["addPlayer", { team_id: 1, name: "Hacked" }],
    ["updatePlayer", { id: 1, team_id: 1, name: "Hacked" }],
    ["removePlayer", { id: 1, team_id: 1 }],
    ["addTournament", { name: "Hacked" }],
    ["updateTournament", { id: 1, name: "Hacked" }],
    ["removeTournament", { id: 1 }],
    ["setLock", { area: "nets", on: "0" }],
    ["changePassword", { area: "nets", new: "hacked1", again: "hacked1" }],
  ];
  for (const [name, f] of forms) {
    const r = await b.form(name, f);
    assert.notEqual(r.status, 303, `${name} must not succeed`);
  }
  // Nets unlocked is not enough for Admin.
  await b.unlock("nets");
  assert.notEqual((await b.form("addTeam", { name: "Hacked" })).status, 303);
  // Nothing was changed.
  const s = await staff();
  const admin = (await s.html("/admin?tab=teams")).body;
  assert.ok(!admin.includes("Hacked"));
  assert.ok(!(await s.html("/nets?team=1")).body.includes("Hack"), "no session was created");
  assert.equal((await s.get("/api/export/1")).status, 200, "session 1 still exists");
});

test("export and Drive need Nets unlocked", async () => {
  const b = new Browser();
  assert.equal((await b.get("/api/export/1")).status, 401);
  const r = await fetch(`${BASE}/api/drive/1`, { method: "POST" });
  assert.equal(r.status, 401);
});

test("a forged, tampered or replayed cookie is ignored", async () => {
  const b = new Browser();
  await b.unlock("nets");
  const good = b.jar.get("mkr_sess");
  const [body, sig] = good.split(".");
  const now = Date.now();
  const forged = Buffer.from(JSON.stringify({ app: now, nets: now, admin: now })).toString("base64url");
  for (const v of [`${forged}.${sig}`, `${body}.${sig.slice(0, -3)}abc`, forged, "x", "a.b"]) {
    const x = new Browser();
    x.jar.set("mkr_sess", v);
    assert.ok(isLocked(await x.html("/nets"), "nets"), v.slice(0, 20));
    assert.equal((await x.get("/api/export/1")).status, 401);
  }
});

test("changing a password signs out everyone who used the old one", async () => {
  const old = new Browser();
  await old.unlock("nets");
  assert.equal((await old.html("/nets")).status, 200);
  const admin = await staff();
  const ch = await admin.form("changePassword", { area: "nets", new: "nets-new-pass-2", again: "nets-new-pass-2" }, { page: "/admin" });
  assert.equal(ch.msg, "Password changed");
  assert.ok(isLocked(await old.html("/nets"), "nets"), "old unlock no longer works");
  assert.equal((await admin.html("/nets")).status, 200, "the admin who changed it stays in");
  const fresh = new Browser();
  assert.equal((await fresh.unlock("nets", PW.nets)).err, "Wrong password.");
  assert.equal((await fresh.unlock("nets", "nets-new-pass-2")).status, 303);
  // Put it back for the other tests.
  assert.equal((await admin.form("changePassword", { area: "nets", new: PW.nets, again: PW.nets }, { page: "/admin" })).msg, "Password changed");
});

test("changing the admin password needs the current one", async () => {
  const b = await staff();
  const r = await b.form("changePassword", { area: "admin", current: "wrong", new: "whatever1", again: "whatever1" }, { page: "/admin" });
  assert.equal(r.err, "The current admin password is wrong.");
  assert.equal((await b.form("changePassword", { area: "nets", new: "short", again: "short" }, { page: "/admin" })).err, "Use at least 6 characters.");
  assert.equal((await b.form("changePassword", { area: "nets", new: "abcdefgh", again: "abcdefgX" }, { page: "/admin" })).err, "The two new passwords don't match.");
});

test("wrong-password limit: 5 tries, then locked out even with the right password", async () => {
  const b = new Browser("192.0.2.77");
  for (let i = 0; i < 5; i++) assert.equal((await b.unlock("admin", `guess${i}`)).err, "Wrong password.");
  const blocked = await b.unlock("admin");
  assert.match(blocked.err ?? "", /Too many wrong attempts/);
  assert.ok(isLocked(await b.html("/admin"), "admin"));
  // Another visitor is not affected, and the limit is per area.
  assert.equal((await new Browser("192.0.2.78").unlock("admin")).status, 303);
  assert.equal((await b.unlock("nets")).status, 303);
});

test("redirects after sign-in never leave the site", async () => {
  for (const next of ["//evil.example", "/\\evil.example", "https://evil.example", "javascript:alert(1)", "/%0d%0aSet-Cookie:x=1"]) {
    const b = new Browser();
    const r = await b.form("unlock", { area: "nets", next, password: PW.nets }, { page: "/unlock" });
    const u = new URL(r.location, BASE);
    assert.equal(u.origin, BASE, next);
  }
  const b = new Browser();
  const r = await b.form("updateMatch", { id: 1, t: 1, team: 1, match_date: "2026-01-01", opponent: "x", back: "https://evil.example/team" }, { page: "/team" });
  assert.equal(new URL(r.location, BASE).origin, BASE);
  const r2 = await b.form("updateMatch", { id: 1, t: 1, team: 1, match_date: "bad", opponent: "x", back: "/teamevil" }, { page: "/team" });
  assert.equal(new URL(r2.location, BASE).pathname, "/team");
});

test("cross-site requests are refused (CSRF)", async () => {
  const b = await staff();
  const r = await b.form("addTeam", { name: "CSRF team" }, { page: "/admin", origin: "https://evil.example" });
  assert.notEqual(r.status, 303);
  const c = await b.call("saveXI", [1, [1, 2]], { page: "/team/xi", origin: "https://evil.example" });
  assert.notEqual(c.status, 200);
  assert.ok(!(await b.html("/admin?tab=teams")).body.includes("CSRF team"));
});

test("unknown pages and actions fail cleanly", async () => {
  const b = new Browser();
  assert.equal((await b.get("/does-not-exist")).status, 404);
  const r = await b.call("x", [], { id: "00".repeat(21) });
  assert.ok([404, 500].includes(r.status));
  assert.ok(!/at \w+ \(|node_modules|\.ts:\d+/.test(r.text), "no stack traces leak");
});
