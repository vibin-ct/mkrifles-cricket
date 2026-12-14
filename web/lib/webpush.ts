/*
 * Web Push without extra packages: a signed VAPID token (RFC 8292) and an encrypted message (RFC 8291, aes128gcm).
 * The phone's push service (Apple, Google, Mozilla, Microsoft) delivers it; only that phone can read it.
 */
import crypto from "node:crypto";

export type PushSub = { endpoint: string; p256dh: string; auth: string };
export type Vapid = { publicKey: string; privateKey: string; subject: string };

const b64u = (b: Buffer | Uint8Array) => Buffer.from(b).toString("base64url");
const unb64u = (s: string) => Buffer.from(s, "base64url");

/** Only real browser push services: the server never sends requests to any other address (no SSRF). */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^web\.push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];
export function pushEndpointOk(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && PUSH_HOSTS.some((h) => h.test(u.hostname)) && endpoint.length <= 1000;
  } catch {
    return false;
  }
}

/** A new VAPID key pair (base64url: 65-byte public point, 32-byte private scalar). */
export function newVapidKeys() {
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  return { publicKey: b64u(ecdh.getPublicKey()), privateKey: b64u(ecdh.getPrivateKey()) };
}

function vapidKey(v: Vapid) {
  const pub = unb64u(v.publicKey);
  return crypto.createPrivateKey({
    key: { kty: "EC", crv: "P-256", d: v.privateKey, x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) },
    format: "jwk",
  });
}

/** The Authorization header value for one push service. */
export function vapidAuth(endpoint: string, v: Vapid, now = Date.now()): string {
  const head = b64u(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(Buffer.from(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: v.subject })));
  const sig = crypto.sign("sha256", Buffer.from(`${head}.${body}`), { key: vapidKey(v), dsaEncoding: "ieee-p1363" });
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${v.publicKey}`;
}

/** Encrypt a message for one subscription (RFC 8291, single record). */
export function encrypt(payload: string, sub: Pick<PushSub, "p256dh" | "auth">): Buffer {
  const uaPublic = unb64u(sub.p256dh);
  const authSecret = unb64u(sub.auth);
  const ecdh = crypto.createECDH("prime256v1");
  const asPublic = ecdh.generateKeys();
  const shared = ecdh.computeSecret(uaPublic);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]);
  const ikm = Buffer.from(crypto.hkdfSync("sha256", shared, authSecret, keyInfo, 32));
  const salt = crypto.randomBytes(16);
  const cek = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const c = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const sealed = Buffer.concat([c.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, sealed]);
}

/** Send one message. Returns the push service's status: 201 = delivered; 404 / 410 = that phone unsubscribed. */
export async function sendPush(sub: PushSub, payload: string, v: Vapid, fetcher: typeof fetch = fetch): Promise<number> {
  if (!pushEndpointOk(sub.endpoint)) return 400;
  const res = await fetcher(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: vapidAuth(sub.endpoint, v),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(24 * 3600),
      Urgency: "normal",
    },
    body: new Uint8Array(encrypt(payload, sub)),
    signal: AbortSignal.timeout(8000),
    redirect: "error",
  });
  return res.status;
}
