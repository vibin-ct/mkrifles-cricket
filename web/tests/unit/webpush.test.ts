// Web Push: the message a phone receives decrypts to what we sent, and the VAPID token is validly signed.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { encrypt, newVapidKeys, pushEndpointOk, sendPush, vapidAuth } from "../../lib/webpush.ts";

/** What the phone does (RFC 8291), written independently of encrypt(). */
function phoneDecrypts(body: Buffer, ua: crypto.ECDH, auth: Buffer): string {
  const salt = body.subarray(0, 16);
  const idlen = body[20];
  const asPublic = body.subarray(21, 21 + idlen);
  const sealed = body.subarray(21 + idlen);
  const shared = ua.computeSecret(asPublic);
  const info = Buffer.concat([Buffer.from("WebPush: info\0"), ua.getPublicKey(), asPublic]);
  const ikm = Buffer.from(crypto.hkdfSync("sha256", shared, auth, info, 32));
  const cek = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const d = crypto.createDecipheriv("aes-128-gcm", cek, nonce);
  d.setAuthTag(sealed.subarray(sealed.length - 16));
  const plain = Buffer.concat([d.update(sealed.subarray(0, sealed.length - 16)), d.final()]);
  assert.equal(plain[plain.length - 1], 2, "last-record padding delimiter");
  return plain.subarray(0, plain.length - 1).toString();
}

test("a phone can decrypt the message, and only that phone", () => {
  const ua = crypto.createECDH("prime256v1");
  ua.generateKeys();
  const auth = crypto.randomBytes(16);
  const sub = { p256dh: ua.getPublicKey().toString("base64url"), auth: auth.toString("base64url") };
  const msg = JSON.stringify({ title: "Nets on Thu 18 Dec", body: "Indoor school · £8" });
  assert.equal(phoneDecrypts(encrypt(msg, sub), ua, auth), msg);
  const other = crypto.createECDH("prime256v1");
  other.generateKeys();
  assert.throws(() => phoneDecrypts(encrypt(msg, sub), other, auth));
});

test("the VAPID token is signed with our key for the push service's address", () => {
  const k = newVapidKeys();
  const h = vapidAuth("https://fcm.googleapis.com/fcm/send/abc", { ...k, subject: "https://example.test" });
  const [, t, key] = /^vapid t=([^,]+), k=(.+)$/.exec(h)!;
  assert.equal(key, k.publicKey);
  const [head, body, sig] = t.split(".");
  const claims = JSON.parse(Buffer.from(body, "base64url").toString());
  assert.equal(claims.aud, "https://fcm.googleapis.com");
  assert.ok(claims.exp > Date.now() / 1000);
  const pub = Buffer.from(k.publicKey, "base64url");
  const verifyKey = crypto.createPublicKey({ key: { kty: "EC", crv: "P-256", x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33).toString("base64url") }, format: "jwk" });
  assert.ok(crypto.verify("sha256", Buffer.from(`${head}.${body}`), { key: verifyKey, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url")));
});

test("only real push services are ever contacted", async () => {
  for (const ok of ["https://fcm.googleapis.com/fcm/send/x", "https://web.push.apple.com/abc", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://db5p.notify.windows.com/w/?token=x"])
    assert.ok(pushEndpointOk(ok), ok);
  for (const bad of ["http://fcm.googleapis.com/x", "https://localhost/x", "https://169.254.169.254/latest", "https://fcm.googleapis.com.evil.test/x", "https://fcm.googleapis.com:8443/x", "not a url"])
    assert.ok(!pushEndpointOk(bad), bad);
  let called = false;
  const fake = (async () => ((called = true), new Response(null, { status: 201 }))) as unknown as typeof fetch;
  const k = { ...newVapidKeys(), subject: "https://example.test" };
  assert.equal(await sendPush({ endpoint: "https://127.0.0.1/x", p256dh: "", auth: "" }, "hi", k, fake), 400);
  assert.equal(called, false);
});
