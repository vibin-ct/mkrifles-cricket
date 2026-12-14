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
  // Send what the approval card holds: its suggested player (empty when no name matches).
  const h = (await admin.html("/admin")).body;
  const card = h.slice(h.indexOf(`data-member="${id}"`));
  const player_id = link ?? /name="player_id" value="([^"]*)"/.exec(card)?.[1] ?? "";
  const r = await admin.form("decideMember", { id, decision: "approve", player_id }, { page: "/admin" });
  assert.match(r.msg ?? "", /Approved/);
  return b;
}

before(async () => {
  admin = new Browser();
  const s = await admin.form("signIn", ADMIN, { page: "/signin" });
  assert.equal(s.err, null, "admin member exists (accounts tests run first)");
  ben = await member("Ben Carter", "ben"); // a demo player
  loner = await member("Nobody Atall", "loner", ""); // left unlinked on purpose
});

after(async () => {
  for (const id of made) await admin.form("removeMember", { id }, { page: "/admin" });
});

test("approving links the account to the player with the same name", async () => {
  // The approval card's suggested player is sent with the form, so a plain approve still links.
  const h = (await ben.html("/club")).body;
  assert.match(h, /Hi Ben/);
  assert.match(h, /Next nets/);
  assert.match(h, /My season/);
  assert.match((await ben.html("/me")).body.replace(/<!-- -->/g, ""), /Linked: Ben Carter/);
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
  assert.equal(data.player.name, "Ben Carter");
  assert.match(data.account.email, /^ben\./);
  assert.ok(!JSON.stringify(data).includes("scrypt$"), "no password hash");
  const owed = data.nets.reduce((t, n) => t + (n.attended && !n.paid ? Math.max(0, n.fee - n.amount_paid) : 0), 0);
  const h = (await ben.html("/club")).body.replace(/<!-- -->/g, "");
  if (owed > 0) assert.match(h, new RegExp(`You owe £${owed.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`));
  else assert.match(h, /Nothing to pay/);
});

test("Fixtures: my team's games, no selections for games still to come", async () => {
  const h = (await ben.html("/fixtures")).body;
  assert.match(h, /Coming up/);
  assert.match(h, /Played/);
  assert.ok(!/\d+\/11 picked/.test(h), "no picked counts");
  const coming = h.slice(h.indexOf("Coming up"), h.indexOf(">Played<"));
  assert.ok(!coming.includes("You played"));
});

test("the tab bar: players get My Club, Fixtures, Me; admins get My Club, Nets, Team, Admin", async () => {
  const nav = (h) => [...(h.match(/<nav[^>]*aria-label="Main"[\s\S]*?<\/nav>/)?.[0] ?? "").matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(nav((await ben.html("/club")).body), ["/club", "/fixtures", "/me"]);
  assert.deepEqual(nav((await admin.html("/club")).body), ["/club", "/nets", "/team", "/admin"]);
  assert.match((await admin.html("/club")).body, /href="\/fixtures"/, "Fixtures still one tap away for committee");
});

test("an account with no linked player is told so, and sees nobody's data", async () => {
  const h = (await loner.html("/club")).body;
  assert.match(h, /isn(&#x27;|')t linked to a player yet/);
  assert.ok(!h.includes("You owe"));
  const data = await (await loner.get("/api/me/export")).json();
  assert.equal(data.player, null);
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
  assert.ok(!/Hi |My season/.test(r.body));
  const w = new Browser();
  await w.form("register", { name: "Wait Ing", email: `wait.${tag}@club.test`, password: "club-pass-123" }, { page: "/register" });
  made.push(await idOf(`wait.${tag}@club.test`));
  const page = await w.html("/club");
  assert.equal(new URL(page.location ?? "/x", BASE).pathname === "/pending" || /pending/.test(page.body), true);
});
