// The fixing agent's link to the app (see docs/app-watch-agent.md). The key stays in its file and is never printed.
//   node scripts/agent.mjs list
//   node scripts/agent.mjs close <id> fixed|needs_you|no_fix "<what was done, in plain English>" [commit]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const APP = process.env.APP_URL || "https://mkriflescc.vercel.app";
let key = process.env.AGENT_KEY;
try {
  key ||= fs.readFileSync(path.join(os.homedir(), ".mkrifles", "agent-key"), "utf8").trim();
} catch {
  console.error("No key yet: run  node scripts/agent-key.mjs");
  process.exit(2);
}
const [cmd, id, status, note, commit = ""] = process.argv.slice(2);
const headers = { authorization: `Bearer ${key}`, "content-type": "application/json" };
let r;
if (cmd === "list") r = await fetch(`${APP}/api/activity/feed`, { headers, redirect: "error" });
else if (cmd === "close") r = await fetch(`${APP}/api/activity/feed`, { method: "POST", headers, redirect: "error", body: JSON.stringify({ id: Number(id), status, note, commit }) });
else {
  console.error("Use: list, or close <id> <fixed|needs_you|no_fix> <note> [commit]");
  process.exit(2);
}
const text = await r.text();
if (!r.ok) {
  console.error(`${r.status} ${text}`);
  process.exit(1);
}
console.log(JSON.stringify(JSON.parse(text), null, 2));
