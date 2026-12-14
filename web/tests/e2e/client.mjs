// A tiny browser for the tests: cookie jar, form posts and server-action calls, all over plain HTTP.
import fs from "node:fs";
import path from "node:path";

export const BASE = process.env.TEST_BASE ?? "http://localhost:3210";
export const PW = { nets: "nets-test-pass-1", admin: "admin-test-pass-1" };

/** Server-action ids from the build, by function name (same order as the exports in app/actions.ts). */
let actionIds;
/** Looked up on first use, so the test runner can import this file before it builds the app. */
export const ACTIONS = new Proxy({}, { get: (_t, name) => (actionIds ??= findActions())[name] });
function findActions() {
  const names = [...fs.readFileSync("app/actions.ts", "utf8").matchAll(/^export async function (\w+)/gm)].map((m) => m[1]);
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".js") ? [path.join(d, e.name)] : []));
  for (const f of walk(".next/server")) {
    const ids = [...fs.readFileSync(f, "utf8").matchAll(/\(0,[\w$]+\.[\w$]+\)\([\w$]+,"([0-9a-f]{40,42})",null\)/g)].map((m) => m[1]);
    if (ids.length === names.length) return Object.fromEntries(names.map((n, i) => [n, ids[i]]));
  }
  throw new Error("Couldn't find the server-action ids in .next; run `npm run build` first");
}

export class Browser {
  jar = new Map();
  constructor(ip = `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`) {
    this.ip = ip; // a different visitor address per browser, so the wrong-password limit doesn't mix tests
  }
  cookie() {
    return [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ");
  }
  keep(res) {
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [kv] = c.split(";");
      const i = kv.indexOf("=");
      this.jar.set(kv.slice(0, i), kv.slice(i + 1));
    }
  }
  async get(url, headers = {}) {
    const res = await fetch(BASE + url, { redirect: "manual", headers: { cookie: this.cookie(), "x-real-ip": this.ip, ...headers } });
    this.keep(res);
    return res;
  }
  async html(url) {
    const r = await this.get(url);
    return { status: r.status, location: r.headers.get("location"), body: await r.text() };
  }
  /** Submit a form the way a browser without JavaScript does. Returns status and redirect target. */
  async form(action, fields, { page = "/", origin = BASE, headers = {} } = {}) {
    const fd = new FormData();
    fd.set(`$ACTION_ID_${ACTIONS[action]}`, "");
    for (const [k, v] of Object.entries(fields)) fd.set(k, String(v));
    const res = await fetch(BASE + page, {
      method: "POST",
      redirect: "manual",
      body: fd,
      headers: { cookie: this.cookie(), origin, "x-real-ip": this.ip, ...headers },
    });
    this.keep(res);
    const loc = res.headers.get("location");
    return { status: res.status, location: loc, msg: loc ? new URL(loc, BASE).searchParams.get("msg") : null, err: loc ? new URL(loc, BASE).searchParams.get("err") : null };
  }
  /** Call a server action the way the app's JavaScript does. Returns status and the action's return value. */
  async call(action, args, { page = "/", origin = BASE, id = ACTIONS[action] } = {}) {
    const res = await fetch(BASE + page, {
      method: "POST",
      redirect: "manual",
      body: JSON.stringify(args),
      headers: { "next-action": id, "content-type": "text/plain;charset=UTF-8", accept: "text/x-component", cookie: this.cookie(), origin, "x-real-ip": this.ip },
    });
    this.keep(res);
    const text = await res.text();
    const line = text.split("\n").find((l) => /^1:/.test(l));
    let value;
    try {
      value = line ? JSON.parse(line.slice(2)) : undefined;
    } catch {
      value = undefined;
    }
    return { status: res.status, value, text };
  }
  async unlock(area, password = PW[area]) {
    return this.form("unlock", { area, next: "/", password }, { page: "/unlock" });
  }
}

/** A browser with Nets and Admin unlocked. */
export async function staff() {
  const b = new Browser();
  await b.unlock("nets");
  await b.unlock("admin");
  return b;
}

/** Ids shown in links on a page, e.g. ids(html, "s") for ?s=12 links. */
export const ids = (html, key) => [...new Set([...html.matchAll(new RegExp(`[?&;]${key}=(\\d+)`, "g"))].map((m) => Number(m[1])))];

/**
 * Is this page the "please unlock" answer? Pages with a loading skeleton stream their redirect, so a
 * locked page is either a 307 to /unlock or a 200 that only holds a redirect tag. Either way it must
 * carry none of the club's data.
 */
export function isLocked(r, area) {
  const to = new RegExp(`/unlock\\?area=${area}`);
  if (r.status === 307) return to.test(r.location ?? "");
  const redirect = /id="__next-page-redirect"[^>]*url=\/unlock\?area=(\w+)/.exec(r.body ?? "");
  const leak = /Aarav|Perf Player|Outstanding|Attendance %|£\d/.test(r.body ?? "");
  return r.status === 200 && redirect?.[1] === area && !leak;
}
