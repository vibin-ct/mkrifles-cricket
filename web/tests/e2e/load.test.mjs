// Load test: 40 members using the app at the same moment, as on a Friday after "New nets session" goes out.
// Checks that nothing fails and that nothing is lost or counted twice when everyone taps together.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Browser } from "./client.mjs";

const N = 40;
const ADMIN = { email: "admin@club.test", password: "admin-member-pass-1" }; // made by accounts.test.mjs
const tag = Date.now().toString(36);
const PASS = "load-pass-123";
const who = (i) => `Load ${String(i).padStart(2, "0")} ${tag}`;
const email = (i) => `load${i}.${tag}@club.test`;
const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString("en-CA");
const pct = (a, p) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
let admin, people, sid;

async function timed(label, jobs) {
  const times = [];
  const t0 = performance.now();
  const out = await Promise.all(jobs.map(async (job) => {
    const t = performance.now();
    const r = await job();
    times.push(performance.now() - t);
    return r;
  }));
  console.log(`  ${label}: ${jobs.length} at once, median ${Math.round(pct(times, 0.5))} ms, 95% ${Math.round(pct(times, 0.95))} ms, all done in ${Math.round(performance.now() - t0)} ms`);
  assert.ok(pct(times, 0.95) < 15_000, label);
  return out;
}

before(async () => {
  admin = new Browser();
  assert.equal((await admin.form("signIn", ADMIN, { page: "/signin" })).err, null);
  people = Array.from({ length: N }, () => new Browser());
  await timed("sign up", people.map((b, i) => () => b.form("register", { name: who(i), email: email(i), password: PASS }, { page: "/register" })));
  const html = (await admin.html("/admin")).body;
  const ids = people.map((_, i) => {
    const m = new RegExp(`data-member="(\\d+)"(?:(?!data-member=)[\\s\\S])*?${email(i).replace(/[.]/g, "\\.")}(?=<)`).exec(html);
    assert.ok(m, `request of ${email(i)}`);
    return Number(m[1]);
  });
  const ok = await timed("approve", ids.map((id) => () => admin.form("decideMember", { id, decision: "approve", team: "1" }, { page: "/admin" })));
  assert.equal(ok.filter((r) => /Approved/.test(r.msg ?? "")).length, N);
  const r = await admin.call("saveSession", [{ team_id: 1, session_date: day(6), venue: `Load nets ${tag}`, fee: 5, notes: "", start_time: "19:00", end_time: "21:00", players: [] }], { page: "/nets/session" });
  assert.equal(r.value?.ok, true);
  sid = r.value.id;
});

after(async () => {
  if (sid) await admin.form("deleteSession", { id: sid, team: 1 }, { page: "/nets" });
  const gone = await timed("delete account", people.map((b) => () => b.form("deleteMyAccount", { password: PASS }, { page: "/me" })));
  assert.equal(gone.filter((r) => /deleted/.test(r.msg ?? "")).length, N);
});

test("40 members sign in at the same moment, and other pages keep answering meanwhile", async () => {
  const fresh = people.map(() => new Browser());
  let slowest = 0;
  let going = true;
  const watch = (async () => {
    while (going) {
      const t = performance.now();
      assert.equal((await fetch(new URL("/api/version", process.env.TEST_BASE ?? "http://localhost:3210"))).status, 200);
      slowest = Math.max(slowest, performance.now() - t);
    }
  })();
  const r = await timed("sign in", fresh.map((b, i) => () => b.form("signIn", { email: email(i), password: PASS }, { page: "/signin" })));
  going = false;
  await watch;
  assert.ok(r.every((x) => x.err === null), "everyone got in");
  console.log(`  slowest other request during that: ${Math.round(slowest)} ms`);
  people = fresh;
});

test("40 members open every player page at once: no errors, each sees only themselves", async () => {
  for (const url of ["/club", "/club/matches", "/club/payments", "/me"]) {
    const r = await timed(url, people.map((b) => () => b.html(url)));
    assert.ok(r.every((x) => x.status === 200 && !/error-digest/.test(x.body)), url);
    if (url === "/me") r.forEach((x, i) => {
      assert.ok(x.body.includes(email(i)), "my own page");
      assert.ok(!x.body.includes(email((i + 1) % N)), "never the next person's");
    });
  }
});

test("40 members tap Available together, some twice: every reply counted exactly once", async () => {
  const taps = people.flatMap((b, i) => (i % 4 === 0 ? [b, b] : [b]));
  const r = await timed("tap Available", taps.map((b) => () => b.form("replyNets", { session: sid, reply: "in" }, { page: "/club" })));
  assert.ok(r.every((x) => x.msg === "You're in. See you there!"));
  const live = await timed("who's coming", people.map((b) => async () => (await (await b.get("/api/club/replies")).json()).find((s) => s.id === sid)));
  live.forEach((s, i) => {
    assert.equal(s.available, N);
    assert.equal(s.others.length, N - 1, "everyone else, each once");
    assert.ok(!s.others.includes(who(i)), "not myself");
  });
  const att = (await admin.html(`/nets/attendance?team=1&s=${sid}`)).body.replace(/<!-- -->/g, "");
  assert.match(att, new RegExp(`Replies: ${N} available · 0 not`));
});
