// Admin > Activity: use and problems are recorded for members only, admins alone see them, the agent's feed is locked.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { BASE, Browser, PW } from "./client.mjs";

const ADMIN = { name: "Activity Admin", email: "activity.admin@club.test", password: "admin-member-pass-1" };
const KEY = "test-only-agent-key-0123456789abcdef";
const tag = Date.now().toString(36);
let admin, player;

const post = (b, body, headers = {}) =>
  fetch(`${BASE}/api/activity`, { method: "POST", headers: { cookie: b.cookie(), "content-type": "application/json", "user-agent": "iPhone", ...headers }, body: JSON.stringify(body) });
const feed = (opts = {}, key = KEY) =>
  fetch(`${BASE}/api/activity/feed`, { ...opts, headers: { authorization: `Bearer ${key}`, "content-type": "application/json" } });
const open = async (text) => (await (await feed()).json()).problems.find((p) => p.message.includes(text));
const close = async (body) => (await feed({ method: "POST", body: JSON.stringify(body) })).json();
const page = async () => (await admin.html("/admin/activity")).body.replace(/<!-- -->/g, "");

before(async () => {
  admin = new Browser();
  const r = await admin.form("setupFirstAdmin", { admin_password: PW.admin, ...ADMIN, again: ADMIN.password }, { page: "/setup" });
  if (/already done/.test(r.err ?? "")) {
    // An earlier file made the first admin.
    const s = await admin.form("signIn", { email: "admin@club.test", password: ADMIN.password }, { page: "/signin" });
    assert.equal(s.err, null);
  }
  player = new Browser();
  const email = `tracy.${tag}@club.test`;
  await player.form("register", { first: "Tracy", last: tag, email, password: "player-pass-1" }, { page: "/register" });
  await post(player, { view: "/nets" }); // still waiting for approval: must not count
  const h = (await admin.html("/admin")).body;
  const id = new RegExp(`data-member="(\\d+)"(?:(?!data-member=)[\\s\\S])*?${email.replace(/\./g, "\\.")}`).exec(h)[1];
  const d = await admin.form("decideMember", { id, decision: "approve" }, { page: "/admin" });
  assert.equal(d.err, null);
  await player.form("signIn", { email, password: "player-pass-1" }, { page: "/signin" });
});

test("views are counted for approved members and shown to admins only", async () => {
  assert.match(await page(), /Using it now/);
  assert.equal((await post(player, { view: "/club/payments" })).status, 204);
  assert.equal((await post(player, { views: ["/club/payments", "/club", "/club/payments"] })).status, 204);
  const h = await page();
  assert.match(h, new RegExp(`Tracy ${tag}`));
  assert.match(h, /My payments[\s\S]{0,200}1 member · 3 views/);
  assert.doesNotMatch(h, /Nets sessions<\/span>/, "the view sent before approval wasn't counted");
  for (const b of [player, new Browser()]) assert.doesNotMatch((await b.html("/admin/activity")).body, /Using it now/);
});

test("the agent's feed needs its key", async () => {
  assert.equal((await feed({}, "wrong")).status, 401);
  assert.equal((await fetch(`${BASE}/api/activity/feed`)).status, 401);
  assert.equal((await feed({ method: "POST", body: "{}" }, "wrong")).status, 401);
  assert.equal((await feed()).status, 200);
});

test("a problem: who faced it, fixed, and opened again if it comes back on the fixed version", async () => {
  const bug = { kind: "save", at: "/club", message: `boom${tag} is not a function for "Ravi" ravi@x.test`, stack: "at f (/_next/static/a.js:1:2)", build: "aaaaaaa1" };
  await post(player, bug);
  await post(player, bug);
  let p = await open(`boom${tag}`);
  assert.equal(p.times, 2);
  assert.equal(p.people, 1);
  assert.doesNotMatch(JSON.stringify(p), /Ravi|ravi|Tracy/, "no names or values in the feed");
  assert.match(await page(), new RegExp(`My Club: a save failed[\\s\\S]*Tracy ${tag}`));

  assert.equal((await close({ id: p.id, status: "fixed", note: "x" })).ok, false, "a fix needs its commit");
  assert.equal((await close({ id: p.id, status: "open", note: "x" })).ok, false);
  assert.equal((await close({ id: p.id, status: "fixed", note: "Saving works again.", commit: "bbbbbbb" })).ok, true);
  assert.equal(await open(`boom${tag}`), undefined);
  assert.match(await page(), /Saving works again\.[\s\S]*version bbbbbbb/);

  await post(player, bug); // a phone still on the old version
  assert.equal(await open(`boom${tag}`), undefined, "old version: stays fixed");
  await post(player, { ...bug, build: "bbbbbbb2" });
  p = await open(`boom${tag}`);
  assert.equal(p.reopened, 1);
});

test("strangers, other sites and nonsense are ignored", async () => {
  await post(new Browser(), { kind: "save", at: "/club", message: `stranger${tag}` });
  await post(player, { kind: "save", at: "/club", message: `cross${tag}` }, { "sec-fetch-site": "cross-site" });
  await post(player, { kind: "other", message: `kind${tag}` });
  await post(player, { kind: "save", message: "Locked. Please unlock and try again." });
  for (const body of [null, 5, [], { view: { a: 1 } }, { views: [null, { a: 1 }] }, { views: "x" }]) assert.equal((await post(player, body)).status, 204);
  const all = JSON.stringify(await (await feed()).json());
  assert.doesNotMatch(all, new RegExp(`(stranger|cross|kind)${tag}|Locked`));
});

test("lost connections are shown to the admin but not given to the agent", async () => {
  await post(player, { kind: "save", at: "/me", message: "Failed to fetch" });
  assert.equal(await open("Failed to fetch"), undefined);
  assert.match(await page(), /Connection trouble \(/);
});

test("a server fault is noted with the member who hit it", async () => {
  const r = await player.call("updateMe", [{}], { page: "/me" });
  assert.equal(r.status, 500);
  let p;
  for (let i = 0; i < 20 && !p; i++) {
    await new Promise((ok) => setTimeout(ok, 100));
    p = (await (await feed()).json()).problems.find((x) => x.screen === "Me" && x.message.includes("is not a function"));
  }
  assert.ok(p, "recorded");
  assert.equal(p.kind, "save");
  assert.equal(p.people, 1);
});

test("a member's data download includes their app use", async () => {
  const d = await (await player.get("/api/me/export")).json();
  assert.ok(d.app_use.some((u) => u.screen === "My payments" && u.views === 3));
  assert.ok(d.app_errors_hit.length > 0);
});
