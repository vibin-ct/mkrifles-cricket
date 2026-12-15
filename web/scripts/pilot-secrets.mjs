// Prints fresh secrets for the pilot's own Vercel project. Nothing is saved or sent anywhere.
//   node scripts/pilot-secrets.mjs
import crypto from "node:crypto";

const letters = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const word = (n) => Array.from({ length: n }, () => letters[crypto.randomInt(letters.length)]).join("");
const ec = crypto.createECDH("prime256v1");
ec.generateKeys();

console.log(`Database password (Supabase script + DATABASE_URL):\n  ${word(32)}\n`);
console.log("Vercel environment variables:");
console.log(`  SESSION_SECRET     ${word(48)}`);
console.log(`  VAPID_PUBLIC_KEY   ${ec.getPublicKey().toString("base64url")}`);
console.log(`  VAPID_PRIVATE_KEY  ${Buffer.concat([Buffer.alloc(32), ec.getPrivateKey()]).subarray(-32).toString("base64url")}`);
