// Signed login cookie. Works in middleware (edge) and on the server: uses Web Crypto only.
export type Area = "app" | "nets" | "admin";
export type Sess = Partial<Record<Area, number>>; // area -> last activity (ms)

export const COOKIE = "mkr_sess";
export const IDLE_MS = 30 * 60 * 1000; // Nets and Admin lock again after 30 minutes without activity
export const MAX_AGE_S = 30 * 24 * 60 * 60; // the whole-app sign-in lasts 30 days

const enc = new TextEncoder();

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET must be set (16+ characters)");
  return "local-development-only-secret";
}

let keyP: Promise<CryptoKey> | null = null;
function key() {
  keyP ??= crypto.subtle.importKey("raw", enc.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
  return keyP;
}

const b64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export async function sign(s: Sess): Promise<string> {
  const body = b64(enc.encode(JSON.stringify(s)));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await key(), enc.encode(body)));
  return `${body}.${b64(sig)}`;
}

export async function read(v: string | undefined): Promise<Sess> {
  if (!v || !v.includes(".")) return {};
  const [body, sig] = v.split(".");
  try {
    const ok = await crypto.subtle.verify("HMAC", await key(), unb64(sig), enc.encode(body));
    if (!ok) return {};
    const s = JSON.parse(new TextDecoder().decode(unb64(body)));
    return typeof s === "object" && s ? (s as Sess) : {};
  } catch {
    return {};
  }
}

/** Drop Nets/Admin unlocks that have been idle too long. */
export function fresh(s: Sess, now = Date.now()): Sess {
  const out: Sess = {};
  if (s.app) out.app = s.app;
  for (const a of ["nets", "admin"] as const) {
    const t = s[a];
    if (t && now - t < IDLE_MS) out[a] = t;
  }
  return out;
}

export const cookieOpts = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: MAX_AGE_S,
};
