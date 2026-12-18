// Personal accounts: request access, approval, roles, sign-in, reset links, accounts-only mode.
// Runs first (alphabetical) and always switches accounts-only mode off again, so later files see today's app.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { BASE, Browser, PW } from "./client.mjs";

const ADMIN = { name: "Test Admin", email: "admin@club.test", password: "admin-member-pass-1" };
const tag = Date.now().toString(36);
const email = (who) => `${who}.${tag}@club.test`;
let admin; // browser signed in as the first admin member

/** Where a page sends you: a 307, or the redirect tag a streamed page carries. */
async function goesTo(b, url) {
  const r = await b.html(url);
  if (r.status >= 300 && r.status < 400) return new URL(r.location, BASE).pathname;
  const m = /id="__next-page-redirect"[^>]*url=([^"?;]+)/.exec(r.body);
  return m ? m[1] : r.status === 200 ? url.split("?")[0] : `status ${r.status}`;
}

async function register(who, password = "player-pass-1", ip) {
  const b = new Browser(ip);
  const r = await b.form("register", { name: `Player ${who}`, email: email(who), phone: "07700 900123", password }, { page: "/register" });
  return { b, r };
}

/** A member's id, read from their card on the Admin page. */
async function memberId(who) {
  const r = await admin.html("/admin");
  const addr = (who.includes("@") ? who : email(who)).replace(/[.]/g, "\\.");
  const m = new RegExp(`data-member="(\\d+)"(?:(?!data-member=)[\\s\\S])*?${addr}(?=<)`).exec(r.body);
  assert.ok(m, `member id for ${who}`);
  return Number(m[1]);
}

before(async () => {
  admin = new Browser();
  // Set-up needs the current admin password; a wrong one is refused.
  const bad = await admin.form("setupFirstAdmin", { admin_password: "nope", ...ADMIN, again: ADMIN.password }, { page: "/setup" });
  assert.match(bad.err ?? "", /admin password is wrong|already done/);
  const r = await admin.form("setupFirstAdmin", { admin_password: PW.admin, ...ADMIN, again: ADMIN.password }, { page: "/setup" });
  if (/already done/.test(r.err ?? "")) {
    const s = await admin.form("signIn", { email: ADMIN.email, password: ADMIN.password }, { page: "/signin" });
    assert.equal(s.err, null);
  } else assert.match(r.msg ?? "", /first admin/);
});

after(async () => {
  // Back to today's mode for the other test files.
  const r = await admin.form("setAccounts", { on: "0" }, { page: "/admin" });
  assert.match(r.msg ?? "", /Accounts are off/);
  // Tidy up: reject the requests and remove the members these tests made (also tests both actions).
  const h = (await admin.html("/admin")).body;
  const html = h.slice(h.indexOf('id="approvals"'));
  const pending = [...html.matchAll(/<div[^>]*data-member="(\d+)"/g)].map((m) => Number(m[1]));
  const members = [...html.matchAll(/<details[^>]*data-member="(\d+)"/g)].map((m) => Number(m[1]));
  const me = await memberId(ADMIN.email);
  for (const id of pending) assert.match((await admin.form("decideMember", { id, decision: "reject" }, { page: "/admin" })).msg ?? "", /Rejected/);
  for (const id of members.filter((x) => x !== me)) assert.match((await admin.form("removeMember", { id }, { page: "/admin" })).msg ?? "", /Removed/);
  // Only the admin's own card is left (rejected requests sit in the folded Rejected list).
  const left = (await admin.html("/admin")).body;
  assert.deepEqual([...left.slice(left.indexOf('id="approvals"')).matchAll(/data-member="(\d+)"/g)].map((m) => Number(m[1])), [me]);
});

test("first-admin set-up closes once an admin exists", async () => {
  const b = new Browser();
  const r = await b.form("setupFirstAdmin", { admin_password: PW.admin, name: "Intruder", email: email("intruder"), password: "intruder-pass-1", again: "intruder-pass-1" }, { page: "/setup" });
  assert.match(r.err ?? "", /already done/);
  assert.match((await b.html("/setup")).body, /Set-up is done/);
});

test("request access: checks input, waits for approval, no duplicate emails", async () => {
  const b = new Browser();
  assert.match((await b.form("register", { name: "", email: email("x"), password: "player-pass-1" }, { page: "/register" })).err ?? "", /first name/);
  assert.match((await b.form("register", { name: "X", email: "not-an-email", password: "player-pass-1" }, { page: "/register" })).err ?? "", /valid email/);
  assert.match((await b.form("register", { name: "X", email: email("x"), password: "short" }, { page: "/register" })).err ?? "", /at least 8/);
  assert.match((await b.form("register", { name: "X".repeat(101), email: email("x"), password: "player-pass-1" }, { page: "/register" })).err ?? "", /under 50/);
  const { b: p, r } = await register("ann");
  assert.equal(new URL(r.location, BASE).pathname, "/pending");
  assert.match((await p.html("/pending")).body, /Waiting for approval/);
  for (const bad of ["a b@club.test", "a@club", "a@club.t", "a..b@club.test", "a@-club.test", "a@club..test", "@club.test"])
    assert.match((await new Browser().form("register", { name: "X", email: bad, password: "player-pass-1" }, { page: "/register" })).err ?? "", /valid email/, bad);
  // Signing up again (email in capitals) never makes a second request.
  await new Browser().form("register", { name: "Ann", email: email("ann").toUpperCase(), password: "other-pass-1" }, { page: "/register" });
  const n = (await admin.html("/admin")).body.split(email("ann")).length;
  await register("ann");
  assert.equal((await admin.html("/admin")).body.split(email("ann")).length, n);
});

test("sign-up needs a first name; the last name is optional and joined on", async () => {
  const none = await new Browser().form("register", { first: " ", last: "Kaur", email: email("nofirst"), password: "player-pass-1" }, { page: "/register" });
  assert.match(none.err ?? "", /first name/);
  const long = await new Browser().form("register", { first: "A".repeat(51), last: "", email: email("long"), password: "player-pass-1" }, { page: "/register" });
  assert.match(long.err ?? "", /under 50/);
  await new Browser().form("register", { first: "Priya", last: "Kaur", email: email("priya"), password: "player-pass-1" }, { page: "/register" });
  await new Browser().form("register", { first: "Kofi", last: "", email: email("kofi"), password: "player-pass-1" }, { page: "/register" });
  const list = (await admin.html("/admin")).body;
  assert.match(list, /Priya Kaur/);
  assert.match(list, />Kofi</);
});

test("sign-up and sign-in never reveal whether an email has an account", async () => {
  const tidy = (h) => h.replace(/nonce="[^"]*"|nonce\\":\\"[^"]*"/g, "").replace(/<script[\s\S]*?<\/script>/g, "");
  const probe = async (who) => {
    const b = new Browser();
    const r = await b.form("register", { name: "Nosy", email: who, password: "guess-pass-99" }, { page: "/register" });
    const cookies = [...b.jar].map(([k, v]) => `${k}:${v.length}`).sort().join();
    const home = await goesTo(b, "/");
    const page = tidy((await b.html("/pending")).body);
    const me = await goesTo(b, "/me");
    const signin = (await new Browser().form("signIn", { email: who, password: "guess-pass-99" }, { page: "/signin" })).err;
    return { at: r.location, err: r.err, cookies, home, page, me, signin };
  };
  const member = await probe(ADMIN.email);
  const stranger = await probe(email("stranger"));
  assert.deepEqual(member, stranger, "a member's email and a brand-new one look identical");
  assert.equal(member.home, "/pending");
  assert.match(member.page, /Request sent/);
  // The real owner, with the right password, is simply signed in.
  const owner = new Browser();
  await owner.form("register", { name: "Me again", email: ADMIN.email, password: ADMIN.password }, { page: "/register" });
  assert.equal(await goesTo(owner, "/"), "/club");
  // A changed ticket is worth nothing.
  const b = new Browser();
  b.jar.set("mkr_wait", "A".repeat(48));
  assert.equal(await goesTo(b, "/pending"), "/signin");
});

test("after approval the phone that signed up is let straight in, and signing out ends that", async () => {
  const { b } = await register("zoe");
  assert.equal(await goesTo(b, "/me"), "/me");
  assert.doesNotMatch((await b.html("/me")).body, /zoe/, "nothing of the account shows before approval");
  await admin.form("decideMember", { id: await memberId("zoe"), decision: "approve" }, { page: "/admin" });
  assert.equal(await goesTo(b, "/"), "/club");
  assert.match((await b.html("/me")).body, /Player zoe/);
  await b.form("signOut", {}, { page: "/me" });
  assert.equal(await goesTo(b, "/pending"), "/signin");
});

test("a waiting member can't do anything a member can, even by calling actions directly", async () => {
  const { b } = await register("waiter");
  const id = await memberId("waiter");
  const r = await b.form("decideMember", { id, decision: "approve", admin: "on" }, { page: "/admin" });
  assert.ok(r.status >= 300 || r.status === 500, "refused");
  assert.equal(await goesTo(b, "/admin"), "/unlock");
  assert.match((await admin.html("/admin")).body, new RegExp(email("waiter").replace(/[.]/g, "\\.")));
  // Still waiting.
  assert.match((await b.html("/pending")).body, /Waiting for approval/);
});

test("sign-in: one message for a wrong password or unknown email; limit after 5 tries", async () => {
  const { b } = await register("sam", "sam-pass-123");
  const fresh = new Browser();
  const unknown = await fresh.form("signIn", { email: email("nobody"), password: "whatever-1" }, { page: "/signin" });
  const wrong = await fresh.form("signIn", { email: email("sam"), password: "whatever-1" }, { page: "/signin" });
  assert.match(unknown.err, /^Wrong email or password/);
  assert.equal(wrong.err, unknown.err);
  for (let i = 0; i < 4; i++) await new Browser().form("signIn", { email: email("sam"), password: `bad-${i}-xxxx` }, { page: "/signin" });
  const locked = await new Browser().form("signIn", { email: email("sam"), password: "sam-pass-123" }, { page: "/signin" });
  assert.match(locked.err ?? "", /Too many|try again/i, "account limited even from a new address");
  assert.match((await b.html("/pending")).body, /Request sent/, "their own phone is unaffected");
});

test("guessing a password in parallel gets no more than 5 tries", async () => {
  await register("para", "para-pass-123");
  const r = await Promise.all(
    Array.from({ length: 30 }, (_, i) => new Browser(`10.77.0.${i}`).form("signIn", { email: email("para"), password: `guess-${i}-xxxx` }, { page: "/signin" })),
  );
  assert.equal(r.filter((x) => /^Wrong email/.test(x.err ?? "")).length, 5, "checked");
  assert.equal(r.filter((x) => /Too many/.test(x.err ?? "")).length, 25, "refused");
});

test("an unlocked phone can't be used to guess the password on Me", async () => {
  const { b } = await register("mel", "mel-pass-1234");
  await admin.form("decideMember", { id: await memberId("mel"), decision: "approve" }, { page: "/admin" });
  for (let i = 0; i < 5; i++) {
    const r = i % 2
      ? await b.form("deleteMyAccount", { password: `guess-${i}-xxx` }, { page: "/me" })
      : await b.form("changeMyPassword", { current: `guess-${i}-xxx`, new: "new-pass-1234", again: "new-pass-1234" }, { page: "/me" });
    assert.match(r.err ?? "", /wrong/i);
  }
  assert.match((await b.form("changeMyPassword", { current: "mel-pass-1234", new: "new-pass-1234", again: "new-pass-1234" }, { page: "/me" })).err ?? "", /Too many/);
  assert.match((await b.form("deleteMyAccount", { password: "mel-pass-1234" }, { page: "/me" })).err ?? "", /Too many/);
});

test("approval with roles: player sees only Me; captain gets Team; nets gets Nets", async () => {
  const { b: player } = await register("pat");
  const { b: cap } = await register("cass");
  const { b: nets } = await register("nina");
  for (const [who, roles] of [["pat", {}], ["cass", { captain: "on" }], ["nina", { nets: "on" }]]) {
    const r = await admin.form("decideMember", { id: await memberId(who), decision: "approve", ...roles }, { page: "/admin" });
    assert.match(r.msg ?? "", /Approved/, who);
  }
  // A form sent without Approve or Reject changes nothing.
  const { b: vague } = await register("vague");
  assert.match((await admin.form("decideMember", { id: await memberId("vague") }, { page: "/admin" })).err ?? "", /Approve or Reject/);
  assert.match((await vague.html("/pending")).body, /Waiting for approval/);
  // A second decision on the same request is refused.
  const again = await admin.form("decideMember", { id: await memberId("pat"), decision: "reject" }, { page: "/admin" });
  assert.match(again.err ?? "", /already dealt with/);

  assert.equal(await goesTo(player, "/"), "/club");
  assert.equal(await goesTo(cap, "/"), "/club");
  assert.equal(await goesTo(nets, "/"), "/club");
  // Signed-in approved members get their tabs without any shared password.
  assert.equal(await goesTo(cap, "/team/xi"), "/team/xi");
  assert.equal(await goesTo(nets, "/nets/attendance"), "/nets/attendance");
  const me = (await player.html("/me")).body;
  assert.match(me, /Player pat/);
  assert.doesNotMatch(me, /href="\/nets"|href="\/admin"/, "player's tab bar has no Nets or Admin");
});

test("members can't raise their own access", async () => {
  const { b } = await register("eve");
  const id = await memberId("eve");
  await admin.form("decideMember", { id, decision: "approve" }, { page: "/admin" });
  const r = await b.form("updateMember", { id, admin: "on", nets: "on", captain: "on" }, { page: "/admin" });
  assert.notEqual(r.msg, "Saved Player eve");
  assert.equal(await goesTo(b, "/"), "/club", "still a player");
  const link = await b.call("makeResetLink", [id], { page: "/admin" });
  assert.ok(!link.value?.url, "no reset links for non-admins");
});

test("admins can't demote or remove themselves", async () => {
  const myId = await memberId(ADMIN.email);
  assert.match((await admin.form("updateMember", { id: myId, captain: "on" }, { page: "/admin" })).err ?? "", /own admin access/);
  assert.match((await admin.form("removeMember", { id: myId }, { page: "/admin" })).err ?? "", /remove yourself/);
});

test("reset link: works once, signs out other devices, old password stops working", async () => {
  const { b: phone } = await register("rita", "rita-old-pass");
  const id = await memberId("rita");
  await admin.form("decideMember", { id, decision: "approve" }, { page: "/admin" });
  const made = await admin.call("makeResetLink", [id], { page: "/admin" });
  assert.equal(made.value?.ok, true);
  const url = new URL(made.value.url);
  assert.match(url.pathname, /^\/reset\/[A-Za-z0-9_-]{40,}$/);
  const token = url.pathname.split("/")[2];
  assert.equal(made.value.phone, "07700 900123");

  const laptop = new Browser();
  assert.match((await laptop.html(url.pathname)).body, /Set a new password/);
  const mismatch = await laptop.form("resetWithLink", { token, new: "rita-new-pass", again: "other-pass-1" }, { page: url.pathname });
  assert.match(mismatch.err ?? "", /don't match/);
  const ok = await laptop.form("resetWithLink", { token, new: "rita-new-pass", again: "rita-new-pass" }, { page: url.pathname });
  assert.match(ok.msg ?? "", /New password saved/);
  assert.equal(await goesTo(laptop, "/"), "/club");

  // Used once only.
  const reuse = await new Browser().form("resetWithLink", { token, new: "hacker-pass-1", again: "hacker-pass-1" }, { page: url.pathname });
  assert.match(reuse.err ?? "", /expired or was already used/);
  assert.match((await new Browser().html(url.pathname)).body, /doesn(&#x27;|')t work/);
  // The phone that was signed in before is signed out.
  assert.equal(await goesTo(phone, "/me"), "/me");
  assert.doesNotMatch((await phone.html("/me")).body, /Player rita/);
  // Old password no longer works, new one does.
  assert.equal((await new Browser().form("signIn", { email: email("rita"), password: "rita-old-pass" }, { page: "/signin" })).err?.slice(0, 23), "Wrong email or password");
  assert.equal((await new Browser().form("signIn", { email: email("rita"), password: "rita-new-pass" }, { page: "/signin" })).err, null);
  // Made-up tokens are refused.
  assert.match((await new Browser().html("/reset/" + "A".repeat(43))).body, /doesn(&#x27;|')t work/);
});

test("a forged or edited sign-in cookie counts as signed out", async () => {
  const real = admin.jar.get("mkr_member");
  const [body, sig] = real.split(".");
  const edited = Buffer.from(JSON.stringify({ m: 1, v: 1 })).toString("base64url");
  for (const v of [`${edited}.${sig}`, `${body}.AAAA`, "garbage", ""]) {
    const x = new Browser();
    x.jar.set("mkr_member", v);
    assert.equal(await goesTo(x, "/pending"), "/signin", v.slice(0, 20));
  }
});

test("delete my account needs my password", async () => {
  const { b } = await register("dora", "dora-pass-123");
  await admin.form("decideMember", { id: await memberId("dora"), decision: "approve" }, { page: "/admin" });
  assert.match((await b.form("deleteMyAccount", { password: "wrong-pass-1" }, { page: "/me" })).err ?? "", /Wrong password/);
  assert.match((await b.form("deleteMyAccount", { password: "dora-pass-123" }, { page: "/me" })).msg ?? "", /deleted/);
  assert.equal((await new Browser().form("signIn", { email: email("dora"), password: "dora-pass-123" }, { page: "/signin" })).err?.slice(0, 23), "Wrong email or password");
});

test("accounts-only mode: shared passwords stop working, everyone signs in as themselves", async () => {
  // Only a signed-in admin member can switch it on (not someone using the shared admin password).
  const shared = new Browser();
  await shared.unlock("admin");
  assert.match((await shared.form("setAccounts", { on: "1" }, { page: "/admin" })).err ?? "", /own admin account/);

  assert.match((await admin.form("setAccounts", { on: "1" }, { page: "/admin" })).msg ?? "", /Accounts are on/);
  const visitor = new Browser();
  assert.equal(await goesTo(visitor, "/nets"), "/signin");
  assert.equal(await goesTo(visitor, "/team"), "/signin");
  assert.equal(await goesTo(visitor, "/"), "/signin");
  // Someone waiting for approval always lands on "Request sent", wherever they go.
  const { b: wanda } = await register("wanda");
  for (const url of ["/", "/club", "/me", "/nets", "/admin"]) assert.equal(await goesTo(wanda, url), "/pending", url);
  const u = await visitor.unlock("nets");
  assert.equal(new URL(u.location, BASE).pathname, "/signin", "shared Nets password refused");
  assert.equal(await goesTo(visitor, "/nets"), "/signin");
  // Someone who unlocked with the shared password before the switch loses access too.
  assert.equal(await goesTo(shared, "/admin"), "/signin");
  const blocked = await shared.call("saveSession", [{ team_id: 1, session_date: "2026-10-10", venue: "Hack", fee: 1, notes: "", start_time: "19:00", end_time: "21:00", players: [] }], { page: "/nets/session" });
  assert.ok(!blocked.value?.ok);

  // Members: a player is sent to Me, not Nets.
  const p = new Browser();
  assert.equal((await p.form("signIn", { email: email("pat"), password: "player-pass-1" }, { page: "/signin" })).err, null);
  assert.equal(await goesTo(p, "/nets"), "/club");
  assert.equal(await goesTo(p, "/admin"), "/club");
  const n = new Browser();
  await n.form("signIn", { email: email("nina"), password: "player-pass-1" }, { page: "/signin" });
  assert.equal(await goesTo(n, "/nets"), "/nets");
  assert.equal(await goesTo(n, "/team"), "/club", "nets manager without captain switch can't open Team");
});

test("a mistaken Reject can be undone, and only by an admin", async () => {
  const { b } = await register("oops");
  const id = await memberId("oops");
  assert.match((await admin.form("decideMember", { id, decision: "reject" }, { page: "/admin" })).msg ?? "", /Rejected/);
  assert.match((await b.html("/pending")).body, /Request not approved/);
  const sneaky = await b.form("undoReject", { id }, { page: "/admin" });
  assert.equal(sneaky.msg, null, "the rejected person can't undo it themselves");
  assert.match((await admin.form("undoReject", { id }, { page: "/admin" })).msg ?? "", /back in Approvals/);
  assert.match((await b.html("/pending")).body, /Waiting for approval/);
  assert.match((await admin.form("undoReject", { id }, { page: "/admin" })).err ?? "", /already dealt with/);
});

/** The admin's sign-in, re-signed with "password last typed" 20 minutes ago (test secret only). */
async function staleAdmin() {
  const b = new Browser();
  for (const [k, v] of admin.jar) b.jar.set(k, v);
  const raw = decodeURIComponent(b.jar.get("mkr_member"));
  const body = JSON.parse(Buffer.from(raw.split(".")[0], "base64url").toString());
  body.x = Date.now() - 20 * 60_000;
  const enc = Buffer.from(JSON.stringify(body)).toString("base64url");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("test-only-secret-0123456789abcdef"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = Buffer.from(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(enc))).toString("base64url");
  b.jar.set("mkr_member", `${enc}.${sig}`);
  return b;
}

test("giving extra access: the admin's password can be typed on the card itself, one tap", async () => {
  await register("inline");
  const id = await memberId("inline");
  const old = await staleAdmin();
  const h = (await old.html("/admin")).body;
  assert.match(h, /Approvals/);
  // Without the password: sent to the confirm page; with a wrong one: nothing changes.
  const none = await old.form("decideMember", { id, decision: "approve", captain: "on" }, { page: "/admin" });
  assert.match(none.location ?? "", /\/confirm/);
  const wrong = await old.form("decideMember", { id, decision: "approve", captain: "on", confirm_password: "nope-nope-1" }, { page: "/admin" });
  assert.match(wrong.err ?? "", /Wrong password/);
  assert.match((await admin.html("/admin")).body, new RegExp(`data-member="${id}" class="glass`), "still waiting");
  // With the right one: approved in one go, and the next change needs no password for 15 minutes.
  const ok = await old.form("decideMember", { id, decision: "approve", captain: "on", confirm_password: ADMIN.password }, { page: "/admin" });
  assert.match(ok.msg ?? "", /Approved/);
  const again = await old.form("updateMember", { id, captain: "on", nets: "on" }, { page: "/admin" });
  assert.match(again.msg ?? "", /Saved/);
});

/** The team ids offered on a waiting request's card: { "MK Rifles CC (club)": "club", "1st XI": "1", ... } */
async function teamOptions(id) {
  const h = (await admin.html("/admin")).body;
  const card = h.slice(h.indexOf(`data-member="${id}"`));
  const sel = card.slice(card.indexOf('name="team"'), card.indexOf("</select>"));
  return Object.fromEntries([...sel.matchAll(/<option value="([^"]+)"[^>]*>([^<]+)</g)].map((m) => [m[2], m[1]]));
}
const teamPill = async (b) => /<span class="pill[^"]*">([^<]+)<\/span>\s*<\/div>/.exec((await b.html("/me")).body.replace(/<!-- -->/g, ""))?.[1];

test("every approval creates a player: in the club by default, or the team the admin picks", async () => {
  const { b: c } = await register("clubby");
  const cid = await memberId("clubby");
  const opts = await teamOptions(cid);
  assert.equal(Object.values(opts)[0], "club", "the club comes first and is the default");
  assert.ok(opts["1st XI"], "other teams can be picked");
  assert.match((await admin.form("decideMember", { id: cid, decision: "approve" }, { page: "/admin" })).msg ?? "", /Approved Player clubby/);
  assert.equal(await teamPill(c), "MK Rifles CC");
  assert.match((await c.html("/club")).body, /My nets/);

  const { b: f } = await register("firsty");
  const fid = await memberId("firsty");
  assert.match((await admin.form("decideMember", { id: fid, decision: "approve", team: opts["1st XI"] }, { page: "/admin" })).msg ?? "", /Approved/);
  assert.equal(await teamPill(f), "1st XI");
  assert.match((await admin.html(`/nets/session?team=${opts["1st XI"]}`)).body, /Player firsty/, "in the Nets player list");
  assert.match((await admin.form("decideMember", { id: fid, decision: "approve", team: "99999" }, { page: "/admin" })).err ?? "", /already dealt with|no longer exists/);

  // Admin can move them later from Members.
  assert.match((await admin.form("updateMember", { id: cid, team: opts["1st XI"] }, { page: "/admin" })).msg ?? "", /Saved/);
  assert.equal(await teamPill(c), "1st XI");

  // Two people with the same name get separate players.
  const twin = async (n) => {
    const b = new Browser();
    await b.form("register", { name: "Twin Same", email: email(`twin${n}`), password: "player-pass-1" }, { page: "/register" });
    const id = await memberId(`twin${n}`);
    await admin.form("decideMember", { id, decision: "approve" }, { page: "/admin" });
    return b;
  };
  await twin(1);
  await twin(2);
  const list = (await admin.html("/admin")).body;
  assert.match(list, />Twin Same</);
  assert.match(list, />Twin Same 2</);
  // Removing an account also removes its player when they have no nets or match history.
  assert.match((await admin.form("removeMember", { id: await memberId("twin2") }, { page: "/admin" })).msg ?? "", /Removed/);
  assert.doesNotMatch((await admin.html("/admin")).body, />Twin Same 2</);
});

test("notifications: only signed-in members, only real push services; new sessions can notify everyone", async () => {
  const { b } = await register("pushy");
  const sub = (endpoint) => {
    const k = crypto.getRandomValues(new Uint8Array(65));
    k[0] = 4;
    return { endpoint, keys: { p256dh: Buffer.from(k).toString("base64url"), auth: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url") } };
  };
  const good = sub(`https://fcm.googleapis.com/fcm/send/test-${tag}`);
  assert.equal((await b.call("savePushSubscription", [good], { page: "/me" })).value?.ok, false, "waiting members can't");
  await admin.form("decideMember", { id: await memberId("pushy"), decision: "approve" }, { page: "/admin" });
  for (const bad of ["https://evil.test/x", "http://fcm.googleapis.com/x", "https://127.0.0.1/x"])
    assert.equal((await b.call("savePushSubscription", [sub(bad)], { page: "/me" })).value?.ok, false, bad);
  assert.equal((await b.call("savePushSubscription", [good], { page: "/me" })).value?.ok, true);
  assert.match((await b.html("/me")).body, /Notifications/);
  // On by default: every page but Me carries the prompt (with the server's public key) for approved members only.
  assert.ok((await b.html("/club")).body.includes("BO9AfJ_kC_M9t5Flscwf8_ln-ShJ7qzetiABwm9-RlwVljOAcN72m9TTi9ZYcTxhVXBLNDsmA56hXVK4KZuoQ7w"), "approved members are asked to allow notifications");
  assert.ok(!(await new Browser().html("/team")).body.includes("BO9AfJ_kC_M9t5Flscwf8_ln-ShJ7qzetiABwm9-RlwVljOAcN72m9TTi9ZYcTxhVXBLNDsmA56hXVK4KZuoQ7w"), "visitors aren't");
  assert.equal((await b.call("removePushSubscription", [good.endpoint], { page: "/me" })).value?.ok, true);
  assert.equal((await new Browser().call("savePushSubscription", [good], { page: "/me" })).value?.ok, false, "signed-out visitors can't");

  // A new session with "Notify all players" saves fine (nobody subscribed here, so it reaches 0 phones).
  const r = await admin.call("saveSession", [{ team_id: 1, session_date: "2026-12-30", venue: `Push nets ${tag}`, fee: 5, notes: "", start_time: "19:00", end_time: "21:00", players: [1], notify: true }], { page: "/nets/session" });
  assert.equal(r.value?.ok, true);
  assert.equal(r.value?.notified, 0);
});
