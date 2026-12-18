// Makes the key the fixing agent uses to read problems (one time). It is saved on this computer, outside the
// project, and copied to the clipboard for Vercel. It is never printed.
//   node scripts/agent-key.mjs
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const file = path.join(os.homedir(), ".mkrifles", "agent-key");
if (!fs.existsSync(file)) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
}
const r = spawnSync("clip", { input: fs.readFileSync(file, "utf8"), shell: true });
console.log(r.status === 0 ? "The key is on your clipboard." : `Couldn't reach the clipboard. The key is in ${file}`);
console.log("In Vercel: the app's project > Settings > Environment Variables > add AGENT_KEY, paste, Production, Save, then redeploy.");
