// Performance tests on the production build with a large club (400 sessions, 12,000 attendance rows).
// Budgets are for a laptop with the local database; the live site is measured separately after deploy.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Browser, staff } from "./client.mjs";

const PERF = 3; // "Perf XI"
const pct = (a, p) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor((a.length * p) / 100))];
export const results = [];

async function measure(b, url, n = 12) {
  await b.get(url); // warm up
  const times = [];
  let bytes = 0;
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    const r = await b.get(url);
    bytes = (await r.arrayBuffer()).byteLength;
    times.push(performance.now() - t0);
    assert.equal(r.status, 200, url);
  }
  const row = { url, p50: Math.round(pct(times, 50)), p95: Math.round(pct(times, 95)), kb: Math.round(bytes / 1024) };
  results.push(row);
  return row;
}

test("every page answers quickly with a large club", async () => {
  const b = await staff();
  const pages = [
    [`/nets?team=${PERF}`, 1500],
    [`/nets/attendance?team=${PERF}`, 1500],
    [`/nets/dashboard?team=${PERF}&range=all`, 2000],
    [`/nets/session?team=${PERF}`, 1500],
    [`/team?t=2&team=${PERF}`, 1500],
    [`/team/xi?t=2&team=${PERF}`, 1500],
    [`/team/appearances?t=2&team=${PERF}`, 1500],
    ["/admin?tab=players&team=3", 1500],
    ["/api/export/10", 2000],
  ];
  for (const [url, budget] of pages) {
    const r = await measure(b, url);
    console.log(`  ${url.padEnd(44)} p50 ${String(r.p50).padStart(4)} ms  p95 ${String(r.p95).padStart(4)} ms  ${r.kb} KB`);
    assert.ok(r.p95 < budget, `${url} p95 ${r.p95} ms > ${budget} ms`);
    // 650 KB before compression: the stress-test club (80 players, 400 sessions) plus the Approvals and Members
    // sections on Admin, and the one-time security code on every script tag.
    assert.ok(r.kb < 650, `${url} is ${r.kb} KB`);
  }
});

test("20 people using the app at once: no errors, no pile-up", async () => {
  const users = await Promise.all(Array.from({ length: 20 }, () => staff()));
  const urls = [`/nets?team=${PERF}`, `/nets/dashboard?team=${PERF}`, `/team/xi?t=2&team=${PERF}`, `/team/appearances?t=2&team=${PERF}`];
  const times = [];
  let errors = 0;
  const t0 = performance.now();
  await Promise.all(
    users.map(async (u, i) => {
      for (let k = 0; k < 4; k++) {
        const s = performance.now();
        const r = await u.get(urls[(i + k) % urls.length]);
        await r.arrayBuffer();
        if (r.status !== 200) errors++;
        times.push(performance.now() - s);
      }
    }),
  );
  const wall = performance.now() - t0;
  console.log(`  80 requests from 20 users: ${Math.round(wall)} ms total, p50 ${Math.round(pct(times, 50))} ms, p95 ${Math.round(pct(times, 95))} ms`);
  assert.equal(errors, 0);
  assert.ok(pct(times, 95) < 8000);
});

test("saving is fast: attendance for 30 players and an XI", async () => {
  const b = await staff();
  const page = (await b.html(`/nets/attendance?team=${PERF}&s=10`)).body;
  const rows = [...page.matchAll(/\\"id\\":(\d+),\\"name\\":\\"[^\\]*\\",\\"attended\\"/g)].map((m) => Number(m[1]));
  assert.ok(rows.length >= 20, `found ${rows.length} rows`);
  const t0 = performance.now();
  const r = await b.call("saveAttendance", [10, rows.map((id, i) => ({ id, attended: i % 2 === 0, paid: i % 3 === 0, amount: null, paid_date: null }))], { page: "/nets/attendance" });
  const ms = performance.now() - t0;
  assert.equal(r.value?.ok, true);
  console.log(`  save attendance (${rows.length} rows): ${Math.round(ms)} ms`);
  assert.ok(ms < 2500);
  const t1 = performance.now();
  assert.equal((await b.call("saveXI", [5, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]], { page: "/team/xi" })).value?.ok, true);
  assert.ok(performance.now() - t1 < 2500);
});

test("static files are cached for a long time", async () => {
  const b = new Browser();
  const html = (await b.html("/team")).body;
  const js = html.match(/\/_next\/static\/[^"]+\.js/)?.[0];
  assert.ok(js);
  const r = await b.get(js);
  assert.match(r.headers.get("cache-control") ?? "", /max-age=31536000.*immutable/);
});
