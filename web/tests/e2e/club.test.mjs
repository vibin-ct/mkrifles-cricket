// The player's own area: My Club, Fixtures, Download my data. Each person sees only their own numbers.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { BASE, Browser } from "./client.mjs";

const ADMIN = { email: "admin@club.test", password: "admin-member-pass-1" }; // made by accounts.test.mjs
const tag = Date.now().toString(36);
let admin, ben, loner;
const made = [];

async function idOf(email) {
  const h = (await admin.html("/admin")).body;
  const m = new RegExp(`data-member="(\\d+)"(?:(?!data-member=)[\\s\\S])*?${email.replace(/[.]/g, "\\.")}(?=<)`).exec(h);
  assert.ok(m, `id for ${email}`);
  return Number(m[1]);
}

/** Request access and get approved. Named after a demo player, the approval links the two automatically. */
async function member(name, who, link) {
  const b = new Browser();
  const email = `${who}.${tag}@club.test`;
  await b.form("register", { name, email, password: "club-pass-123" }, { page: "/register" });
  const id = await idOf(email);
  made.push(id);
  const r = await admin.form("decideMember", { id, decision: "approve", ...(link ? { team: link } : {}) }, { page: "/admin" });
  assert.match(r.msg ?? "", /Approved/);
  return b;
}

before(async () => {
  admin = new Browser();
  const s = await admin.form("signIn", ADMIN, { page: "/signin" });
  assert.equal(s.err, null, "admin member exists (accounts tests run first)");
  ben = await member("Ben Carter", "ben", "1"); // same name as a demo player, put in 1st XI
  loner = await member("Nobody Atall", "loner"); // the club team by default
});

after(async () => {
  for (const id of made) await admin.form("removeMember", { id }, { page: "/admin" });
});

test("a new member gets their own new player, never someone else's history", async () => {
  const h = (await ben.html("/club")).body;
  assert.match(h, /Hi Ben/);
  assert.match(h, /Next session/);
  assert.match(h, /My nets/);
  assert.ok(!/Went · paid|Went · see Payments/.test(h), "the demo Ben Carter's history is not theirs");
  assert.match(h.replace(/<!-- -->/g, ""), />0<\/div><div[^>]*>Sessions attended/);
  assert.match((await ben.html("/me")).body, /1st XI/);
});

test("My Club shows my own numbers only, never other players'", async () => {
  const h = (await ben.html("/club")).body;
  for (const other of ["Aarav Patel", "Chris Doyle", "Dev Sharma", "Perf Player"]) assert.ok(!h.includes(other), `no ${other}`);
  assert.ok(!/07\d{3} ?\d{6}/.test(h), "no phone numbers");
});

test("what I owe matches my own nets records", async () => {
  const r = await ben.get("/api/me/export");
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-disposition") ?? "", /attachment; filename="mk-rifles-my-data-/);
  assert.equal(r.headers.get("cache-control"), "no-store");
  const data = await r.json();
  assert.match(data.player.name, /^Ben Carter 2$/, "a new player beside the demo Ben Carter, not merged with him");
  assert.match(data.account.email, /^ben\./);
  assert.ok(!JSON.stringify(data).includes("scrypt$"), "no password hash");
  const owed = data.nets.reduce((t, n) => t + (n.attended && !n.paid ? Math.max(0, n.fee - n.amount_paid) : 0), 0);
  const h = (await ben.html("/club/payments")).body.replace(/<!-- -->/g, "");
  if (owed > 0) assert.match(h, new RegExp(`To pay £${owed.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`));
  else assert.match(h, /Nothing to pay/);
});

test("Matches tab: my team's games and my match numbers, apart from nets", async () => {
  const h = (await ben.html("/club/matches")).body.replace(/<!-- -->/g, "");
  assert.match(h, /My matches/);
  assert.match(h, /Games played/);
  assert.match(h, /Picked for/);
  assert.match(h, /Coming up/);
  assert.ok(!/To pay|I&#x27;ve paid|I've paid/.test(h), "no nets payments on the Matches tab");
  const coming = h.slice(h.indexOf("Coming up"), h.indexOf(">Played<"));
  assert.ok(!coming.includes("You played"));
  const old = await ben.html("/fixtures");
  assert.equal(old.status, 307, "old Fixtures link goes to Matches");
});

test("the tab bar: players get My Club and Me; admins get My Club, Nets, Team, Admin, Me", async () => {
  const nav = (h) => [...(h.match(/<nav[^>]*aria-label="Main"[\s\S]*?<\/nav>/)?.[0] ?? "").matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(nav((await ben.html("/club")).body), ["/club", "/me"]);
  assert.deepEqual(nav((await admin.html("/club")).body), ["/club", "/nets", "/team", "/admin", "/me"]);
  const h = (await ben.html("/club")).body;
  assert.match(h, /href="\/club\/matches"/, "Nets, Matches and Payments tabs on My Club");
  assert.match(h, /href="\/club\/payments"/);
});

// ---- Replies and "I've paid" ----
const day = (n) => { const d = new Date(Date.now() + n * 864e5); return d.toLocaleDateString("en-CA"); };
async function session(date, venue) {
  const r = await admin.call("saveSession", [{ team_id: 1, session_date: date, venue, fee: 7, notes: "", players: [] }], { page: "/nets/session" });
  assert.equal(r.value?.ok, true, JSON.stringify(r.value));
  sessions.push(r.value.id);
  return r.value.id;
}
const sessions = [];
after(async () => {
  for (const id of sessions) await admin.form("deleteSession", { id, team: 1 }, { page: "/nets" });
});

test("players reply Available / Not available; the nets manager sees it", async () => {
  const sid = await session(day(5), `Reply nets ${tag}`);
  let h = (await ben.html("/club")).body.replace(/<!-- -->/g, "");
  assert.match(h, new RegExp(`Reply nets ${tag}`));
  assert.match(h, /0 available · 0 not/);
  assert.match(h, /Past sessions/);
  assert.match(h, /Owed now/);
  assert.doesNotMatch(h, /Paid this year/, "no running total of what a player has paid");
  const past = h.slice(h.indexOf("Past sessions"));
  assert.ok(!/<button/.test(past.slice(0, past.indexOf("</main>"))), "past sessions have no buttons");

  const yes = await ben.form("replyNets", { session: sid, reply: "in" }, { page: "/club" });
  assert.equal(yes.msg, "You're in. See you there!");
  h = (await ben.html("/club")).body.replace(/<!-- -->/g, "");
  assert.match(h, /1 available · 0 not/);
  assert.match(h, /✓ Available/);
  let att = (await admin.html(`/nets/attendance?team=1&s=${sid}`)).body.replace(/<!-- -->/g, "");
  assert.match(att, /Replies: 1 available · 0 not/);
  assert.match(att, /Ben Carter 2/, "available players join the list");
  assert.match(att, /Said available/);

  const no = await ben.form("replyNets", { session: sid, reply: "out" }, { page: "/club" });
  assert.equal(no.msg, "Thanks for letting us know");
  att = (await admin.html(`/nets/attendance?team=1&s=${sid}`)).body.replace(/<!-- -->/g, "");
  assert.match(att, /Replies: 0 available · 1 not/);
  assert.match(att, /Not available: Ben Carter 2/);

  const bad = await ben.form("replyNets", { session: sid, reply: "maybe" }, { page: "/club" });
  assert.match(bad.err ?? "", /Tap Available/);
  // Someone not in 1st XI can't answer a 1st XI session.
  const other = await loner.form("replyNets", { session: sid, reply: "in" }, { page: "/club" });
  assert.match(other.err ?? "", /isn't one of yours/);
  // Signed-out visitors can't either.
  const anon = await new Browser().form("replyNets", { session: sid, reply: "in" }, { page: "/club" });
  assert.notEqual(anon.msg, "You're in. See you there!");
});

test("who's coming: names show only to players who said Available, and update live", async () => {
  const sid = await session(day(7), `Live nets ${tag}`);
  const cara = await member(`Cara Live ${tag}`, "cara", "1");
  const live = async (b) => {
    const r = await b.get("/api/club/replies");
    assert.equal(r.headers.get("cache-control"), "private, no-store");
    return r.status === 200 ? (await r.json()).find((s) => s.id === sid) : r.status;
  };
  const reply = (b, v) => b.form("replyNets", { session: sid, reply: v }, { page: "/club" });

  // Cara is in. Ben hasn't answered: he sees the count, not the names (page or live check).
  await reply(cara, "in");
  assert.deepEqual(await live(ben), { id: sid, available: 1, notAvailable: 0, others: [] });
  assert.ok(!(await ben.html("/club")).body.includes(`Cara Live ${tag}`));
  assert.deepEqual((await live(cara)).others, [], "nobody else yet");

  // Ben taps Available: each now sees the other, Cara without opening the page again.
  await reply(ben, "in");
  assert.match((await ben.html("/club")).body, new RegExp(`Who&#x27;s coming[\\s\\S]*Cara Live ${tag}`));
  assert.deepEqual(await live(cara), { id: sid, available: 2, notAvailable: 0, others: ["Ben Carter 2"] });

  // Cara drops out: gone from Ben's list, and she no longer sees the names.
  await reply(cara, "out");
  assert.deepEqual(await live(ben), { id: sid, available: 1, notAvailable: 1, others: [] });
  await reply(ben, "in");
  assert.deepEqual((await live(cara)).others, []);

  // Another team's player and visitors get nothing. The check only ever sends these four fields.
  assert.equal(await live(loner), undefined);
  assert.equal(await live(new Browser()), 401);
  // It runs by itself, so it must not renew anyone's sign-in or unlock.
  assert.equal((await ben.get("/api/club/replies")).headers.getSetCookie().length, 0);

  // Light: 60 checks from 2 players at once stay quick, and each answer is small.
  const t0 = Date.now();
  const rs = await Promise.all(Array.from({ length: 60 }, (_, i) => (i % 2 ? ben : cara).get("/api/club/replies")));
  const size = (await rs[0].text()).length;
  console.log(`  60 live checks at once: ${Date.now() - t0} ms, ${size} bytes each`);
  assert.ok(rs.every((r) => r.status === 200));
  assert.ok(size < 2000);
});

test("I've paid marks came + paid by the player; undo; the manager's change wins", async () => {
  const sid = await session(day(-3), `Paid nets ${tag}`);
  const early = await ben.form("iPaid", { session: await session(day(9), `Later nets ${tag}`) }, { page: "/club" });
  assert.match(early.err ?? "", /on the day of the session/);
  await ben.form("replyNets", { session: sid, reply: "in" }, { page: "/club" }).then((r) => assert.match(r.err ?? "", /already happened/));

  // Put on the list by the manager, not yet paid: shows under To pay.
  const add = await admin.call("addSessionPlayers", [sid, [await benPlayer(sid)]], { page: "/nets/attendance" });
  assert.equal(add.value?.ok, true, JSON.stringify(add.value));
  let h = (await ben.html("/club")).body.replace(/<!-- -->/g, "");
  assert.match(h, /To pay £7\.00/, "a reminder on the Nets tab");
  h = (await ben.html("/club/payments")).body.replace(/<!-- -->/g, "");
  assert.match(h, /To pay £7\.00/);
  assert.match(h, /I&#x27;ve paid|I've paid/);

  const paid = await ben.form("iPaid", { session: sid, back: "/club/payments" }, { page: "/club/payments" });
  assert.equal(paid.msg, "Thanks! Marked as paid");
  assert.equal(new URL(paid.location ?? "http://x/club/payments", BASE).pathname, "/club/payments");
  h = (await ben.html("/club/payments")).body.replace(/<!-- -->/g, "");
  assert.match(h, /Paid · by you/);
  assert.match(h, /Nothing to pay/);
  let att = (await admin.html(`/nets/attendance?team=1&s=${sid}`)).body.replace(/<!-- -->/g, "");
  assert.match(att, /by player/);

  const undo = await ben.form("undoIPaid", { session: sid }, { page: "/club" });
  assert.equal(undo.msg, "Undone");
  assert.match((await ben.html("/club/payments")).body.replace(/<!-- -->/g, ""), /To pay £7\.00/);

  // Pays again, then the manager unticks it: the manager wins and the player can't undo the manager's change.
  await ben.form("iPaid", { session: sid }, { page: "/club" });
  const row = /"id":(\d+),"name":"Ben Carter 2"/.exec(att.replace(/\\"/g, '"'));
  assert.ok(row, "Ben's attendance row id");
  const save = await admin.call("saveAttendance", [sid, [{ id: Number(row[1]), attended: true, paid: false, amount: null, paid_date: null }]], { page: "/nets/attendance" });
  assert.equal(save.value?.changed, 1);
  att = (await admin.html(`/nets/attendance?team=1&s=${sid}`)).body.replace(/<!-- -->/g, "");
  assert.ok(!/by player/.test(att));
  const late = await ben.form("undoIPaid", { session: sid }, { page: "/club" });
  assert.match(late.err ?? "", /confirmed by the nets manager/);
  assert.match((await ben.html("/club/payments")).body.replace(/<!-- -->/g, ""), /To pay £7\.00/);

  // The manager marks them absent: nothing to pay, and I've paid is refused.
  await admin.call("saveAttendance", [sid, [{ id: Number(row[1]), attended: false, paid: false, amount: null, paid_date: null }]], { page: "/nets/attendance" });
  assert.match((await ben.html("/club/payments")).body.replace(/<!-- -->/g, ""), /Nothing to pay/);
  const absent = await ben.form("iPaid", { session: sid }, { page: "/club" });
  assert.match(absent.err ?? "", /weren't marked as there/);
});

test("I've paid only for sessions the player went to", async () => {
  const sid = await session(day(-4), `Missed nets ${tag}`);
  const r = await ben.form("iPaid", { session: sid }, { page: "/club/payments" });
  assert.match(r.err ?? "", /weren't marked as there/);
  const h = (await ben.html("/club/payments")).body;
  assert.ok(!h.includes(`Missed nets ${tag}`), "not listed to pay");
  const past = (await ben.html("/club")).body.replace(/<!-- -->/g, "");
  assert.match(past, new RegExp(`Missed nets ${tag}[\\s\\S]*?Didn&#x27;t go|Missed nets ${tag}[\\s\\S]*?Didn't go`), "greyed as missed");
});

/** Ben's player id, from the "Add a player who came" list on the attendance screen. */
async function benPlayer(sid) {
  const h = (await admin.html(`/nets/attendance?team=1&s=${sid}`)).body.replace(/\\"/g, '"');
  const x = /"id":(\d+),"name":"Ben Carter 2","team"/.exec(h);
  assert.ok(x, "Ben Carter 2's player id");
  return Number(x[1]);
}

test("a member in the club team sees club sessions, and nobody's data but their own", async () => {
  const h = (await loner.html("/club")).body;
  assert.match(h, /My nets/);
  assert.ok(!h.includes("To pay"));
  const data = await (await loner.get("/api/me/export")).json();
  assert.equal(data.player.team, "MK Rifles CC");
  assert.deepEqual(data.nets, []);
});

test("Download my data needs a signed-in member", async () => {
  const r = await new Browser().get("/api/me/export");
  assert.equal(r.status, 401);
  const forged = new Browser();
  forged.jar.set("mkr_member", "eyJtIjoxLCJ2IjoxfQ.forged");
  assert.equal((await forged.get("/api/me/export")).status, 401);
});

test("signed-out visitors and waiting members can't open My Club", async () => {
  const v = new Browser();
  const r = await v.html("/club");
  assert.ok([307, 200].includes(r.status));
  assert.ok(!/Hi |My nets/.test(r.body));
  const w = new Browser();
  await w.form("register", { name: "Wait Ing", email: `wait.${tag}@club.test`, password: "club-pass-123" }, { page: "/register" });
  made.push(await idOf(`wait.${tag}@club.test`));
  const page = await w.html("/club");
  assert.equal(new URL(page.location ?? "/x", BASE).pathname === "/pending" || /pending/.test(page.body), true);
});

// ---- Match fees ----
const matchesMade = [];
after(async () => {
  for (const id of matchesMade) await admin.form("deleteMatch", { id, t: 1, team: 1 }, { page: "/team" });
});
async function match(date, opponent, fee) {
  const r = await admin.form("createMatch", { tournament_id: 1, team_id: 1, match_date: date, opponent, venue: "", home_away: "Home", fee }, { page: "/team" });
  assert.equal(r.status, 303, JSON.stringify(r));
  const mid = Number(new URL(r.location, BASE).searchParams.get("m"));
  assert.ok(mid > 0, r.err ?? "match created");
  matchesMade.push(mid);
  return mid;
}
const unq = (h) => h.replace(/<!-- -->/g, "").replace(/\\"/g, '"');

test("match fees: picked players pay from match day; the captain's tracker and the player's I've paid stay in step", async () => {
  const mid = await match(day(-1), `Fee Town ${tag}`, "10");
  const future = await match(day(6), `Later Town ${tag}`, "10");
  const xi = unq((await admin.html(`/team/xi?t=1&team=1&m=${mid}`)).body);
  const benId = Number(/"id":(\d+),"name":"Ben Carter 2"/.exec(xi)?.[1]);
  assert.ok(benId > 0, "Ben's player id");
  for (const m of [mid, future]) {
    const s = await admin.call("saveXI", [m, [benId]], { page: "/team/xi" });
    assert.equal(s.value?.ok, true, JSON.stringify(s.value));
    assert.equal(s.value?.notified, 0, "no phones signed up in tests");
  }

  // The player sees the played match's fee, not the future one's.
  let pay = unq((await ben.html("/club/payments")).body);
  assert.match(pay, /Match fees/);
  assert.match(pay, new RegExp(`vs Fee Town ${tag}`));
  assert.ok(!pay.includes(`Later Town ${tag}`), "nothing to pay before match day");
  assert.match(unq((await ben.html("/club/matches")).body), /Match fees to pay £10\.00/);
  assert.match((await ben.form("iPaidMatch", { match: future }, { page: "/club/payments" })).err ?? "", /isn't due/);
  assert.match((await loner.form("iPaidMatch", { match: mid }, { page: "/club/payments" })).err ?? "", /isn't due/, "only picked players");

  // Reminder job: needs the secret; finds Ben's unpaid fee.
  assert.equal((await new Browser().get("/api/cron/reminders")).status, 401);
  const cron = await fetch(`${BASE}/api/cron/reminders`, { headers: { authorization: "Bearer test-only-cron-secret-0123456789" } });
  assert.equal(cron.status, 200);
  assert.ok((await cron.json()).players >= 1, "Ben is due a reminder");

  // Player pays: the captain's tracker shows it ticked, by player.
  const paid = await ben.form("iPaidMatch", { match: mid }, { page: "/club/payments" });
  assert.equal(paid.msg, "Thanks! Marked as paid");
  let track = unq((await admin.html(`/team/payments?t=1&team=1&m=${mid}`)).body);
  assert.match(track, /Match fee/);
  const row = /"id":(\d+),"name":"Ben Carter 2","paid":true,"paid_by":"player"/.exec(track);
  assert.ok(row, "ticked as paid by player in the tracker");
  pay = unq((await ben.html("/club/payments")).body);
  assert.match(pay, /No match fees to pay/);
  assert.match(pay, /Match fees paid/);

  // Captain unticks: back on the player's list, and the player can't undo the captain's change.
  const off = await admin.call("saveMatchPayments", [mid, [{ id: Number(row[1]), paid: false }]], { page: "/team/payments" });
  assert.equal(off.value?.changed, 1);
  assert.match(unq((await ben.html("/club/payments")).body), /To pay £10\.00/);
  assert.match((await ben.form("undoIPaidMatch", { match: mid }, { page: "/club/payments" })).err ?? "", /confirmed by the captain/);

  // Captain marks all paid: the player has nothing to pay and no more reminders.
  const all = await admin.call("saveMatchPayments", [mid, [{ id: Number(row[1]), paid: true }]], { page: "/team/payments" });
  assert.equal(all.value?.changed, 1);
  assert.match(unq((await ben.html("/club/payments")).body), /No match fees to pay/);
  const again = await fetch(`${BASE}/api/cron/reminders`, { headers: { authorization: "Bearer test-only-cron-secret-0123456789" } });
  const after2 = await again.json();
  assert.equal(after2.sent, 0);

  // With accounts-only mode on, only captains can change match payments (before that, Team is open as today).
  assert.match((await admin.form("setAccounts", { on: "1" }, { page: "/admin" })).msg ?? "", /Accounts are on/);
  try {
    const nope = await ben.call("saveMatchPayments", [mid, [{ id: Number(row[1]), paid: false }]], { page: "/team/payments" });
    assert.notEqual(nope.value?.ok, true);
    assert.match(unq((await ben.html("/club/payments")).body), /No match fees to pay/, "still paid");
  } finally {
    await admin.form("setAccounts", { on: "0" }, { page: "/admin" });
  }
});

test("match day names and the payments tracker: club casing, Pick the XI link, All paid only when nobody owes", async () => {
  const mid = await match(day(-2), "bedford cc", "5");
  assert.match((await admin.form("createMatch", { tournament_id: 1, team_id: 1, match_date: day(-2), opponent: "Bedford cc", venue: "", home_away: "Home", fee: "5" }, { page: "/team" })).err ?? "", /already exists/);
  const page = async () => unq((await admin.html(`/team/payments?t=1&team=1&m=${mid}`)).body).split("<script")[0] + unq((await admin.html(`/team/payments?t=1&team=1&m=${mid}`)).body);
  let h = await page();
  assert.match(h, /vs Bedford CC/);
  assert.match(h, /Nobody picked yet/);
  assert.match(h, new RegExp(`href="/team/xi\\?[^"]*m=${mid}"[^>]*>Pick the XI`));

  const xi = unq((await admin.html(`/team/xi?t=1&team=1&m=${mid}`)).body);
  const benId = Number(/"id":(\d+),"name":"Ben Carter 2"/.exec(xi)?.[1]);
  assert.equal((await admin.call("saveXI", [mid, [benId]], { page: "/team/xi" })).value?.ok, true);
  h = await page();
  assert.match(h, /Mark everyone as paid/);
  assert.doesNotMatch(h, /Everyone paid/, "no All paid banner while someone owes");
  const row = /"id":(\d+),"name":"Ben Carter 2","paid":false/.exec(h);
  assert.ok(row);
  await admin.call("saveMatchPayments", [mid, [{ id: Number(row[1]), paid: true }]], { page: "/team/payments" });
  h = await page();
  assert.match(h, /All paid[\s\S]*Everyone paid £5\.00/);
  assert.doesNotMatch(h, /Mark everyone as paid/);
});

test("attendance shows — until a session has been completed, not 0%", async () => {
  const ann = await member(`Ann Firsttimer ${tag}`, "annf", "1");
  const sid = await session(day(0), `Tonight ${tag}`);
  await ann.form("replyNets", { session: sid, reply: "in" }, { page: "/club" });
  const h = unq((await ann.html("/club")).body);
  assert.match(h, /You&#x27;re in/);
  assert.match(h, />—<\/div><div[^>]*>Attendance</);
});
