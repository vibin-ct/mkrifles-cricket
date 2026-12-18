import { timingSafeEqual } from "node:crypto";
import { closeProblem, openProblems, OUTCOMES, type Outcome } from "@/lib/activity";
import { posInt } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** For the fixing agent only: "Authorization: Bearer <AGENT_KEY>". Off without AGENT_KEY. It can read open faults and write what was done, nothing else. */
function refuse(req: Request): Response | null {
  const key = process.env.AGENT_KEY?.trim();
  if (!key || key.length < 32) return new Response("Not set up", { status: 503 });
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${key}`);
  return got.length === want.length && timingSafeEqual(got, want) ? null : new Response("Unauthorised", { status: 401 });
}

export async function GET(req: Request) {
  return refuse(req) ?? Response.json({ problems: await openProblems() }, { headers: { "cache-control": "no-store" } });
}

export async function POST(req: Request) {
  const no = refuse(req);
  if (no) return no;
  const b = (await req.json().catch(() => null)) as { id?: unknown; status?: unknown; note?: unknown; commit?: unknown } | null;
  const id = posInt(b?.id);
  const note = String(b?.note ?? "").trim().slice(0, 400);
  const commit = String(b?.commit ?? "").trim();
  if (!id || !OUTCOMES.includes(b?.status as Outcome) || !note) return Response.json({ ok: false, error: "Needs id, status and note" }, { status: 400 });
  if (commit ? !/^[0-9a-f]{7,40}$/.test(commit) : b?.status === "fixed") return Response.json({ ok: false, error: "A fix needs its commit" }, { status: 400 });
  return Response.json({ ok: await closeProblem(id, b?.status as Outcome, note, commit) });
}
