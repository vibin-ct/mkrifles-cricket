import "server-only";
import crypto from "node:crypto";
import { q } from "./db";
import { addDays } from "./format";
import { deviceOf, isConnection, isExpected, safeStack, safeText, screenOf, shareOfDays, type Kind } from "./activityrules";
import { today } from "./rules";

/*
 * App activity (Admin > Activity): which members open the app and which problems they hit.
 * Nothing here may ever break the page it watches, so every write fails quietly.
 */
const BUILD = process.env.NEXT_PUBLIC_BUILD ?? "dev";

/** Screens a member has just opened, added to today's count. */
export async function recordViews(member: number, addresses: unknown[]) {
  const count = new Map<string, number>();
  for (const a of addresses.slice(0, 20)) count.set(screenOf(a), (count.get(screenOf(a)) ?? 0) + 1);
  for (const [screen, n] of count)
    await q(
      `insert into app_usage as u (member_id, day, screen, views) values ($1, $2::date, $3, $4)
       on conflict (member_id, day, screen) do update set views = u.views + excluded.views, last_at = now() where u.views < 1000`,
      [member, today(), screen, n],
    );
  if (Math.random() < 0.01) await tidy();
}

/** Daily use is kept for 13 months; who hit which problem for 6 months. */
async function tidy() {
  await q("delete from app_usage where day < current_date - 400");
  await q("delete from app_problem_hits where at < now() - interval '180 days'");
}

export type Report = { kind: Kind; address: unknown; message: unknown; stack?: unknown; member: number | null; build?: unknown; ua?: string | null };

/**
 * Store a problem. The same problem on the same screen is one entry, however many players hit it.
 * A fixed one that comes back on a version that has the fix is opened again.
 */
export async function recordProblem(r: Report) {
  const raw = String(r.message ?? "");
  if (isExpected(raw)) return;
  const kind: Kind = isConnection(raw) ? "connection" : r.kind;
  const screen = screenOf(r.address);
  const message = safeText(raw) || "No details";
  const build = /^[\w-]{1,64}$/.test(String(r.build ?? "")) ? String(r.build) : BUILD;
  const key = crypto.createHash("sha256").update([kind, screen, message].join("|")).digest("hex");
  const row = (
    await q(
      `insert into app_problems (fingerprint, kind, screen, message, stack)
       select $1, $2, $3, $4, $5
       where exists (select 1 from app_problems where fingerprint = $1)
          or (select count(*) from app_problems where first_at > now() - interval '1 day') < 100
       on conflict (fingerprint) do update set last_at = now()
       returning id, status, fix_commit`,
      [key, kind, screen, message, safeStack(r.stack)],
    )
  )[0];
  if (!row) return;
  if (row.status === "fixed") {
    const seen = await q("select 1 from app_problem_hits where problem_id = $1 and build = $2 limit 1", [row.id, build]);
    if (!seen.length || build.startsWith(String(row.fix_commit || "-")))
      await q("update app_problems set status = 'open', reopened = reopened + 1 where id = $1 and status = 'fixed'", [row.id]);
  }
  await q(
    `insert into app_problem_hits (problem_id, member_id, build, device)
     select $1, (select id from members where id = $2::int), $3, $4
     where (select count(*) from app_problem_hits where problem_id = $1 and member_id is not distinct from $2::int and at > now() - interval '1 day') < 20`,
    [row.id, r.member, build, deviceOf(r.ua)],
  );
}

// ---------------- the fixing agent ----------------
export type OpenProblem = { id: number; kind: Kind; screen: string; message: string; stack: string; first_at: string; last_at: string; times: number; people: number; devices: string; builds: string; reopened: number; last_fix: string };

/** Open faults in the app itself, for the agent. No names: it only needs how many people were affected. */
export async function openProblems(): Promise<OpenProblem[]> {
  await q("insert into settings (name, value) values ('agent_seen', $1) on conflict (name) do update set value = excluded.value", [new Date().toISOString()]);
  return (await q(
    `select p.id, p.kind, p.screen, p.message, p.stack, p.first_at::text as first_at, p.last_at::text as last_at, p.reopened, p.fix_commit as last_fix,
            count(h.id)::int as times, count(distinct h.member_id)::int as people,
            coalesce(string_agg(distinct h.device, ', '), '') as devices, coalesce(string_agg(distinct left(h.build, 7), ', '), '') as builds
     from app_problems p left join app_problem_hits h on h.problem_id = p.id
     where p.status = 'open' and p.kind <> 'connection' group by p.id order by times desc, p.id limit 20`,
  )) as OpenProblem[];
}

export const OUTCOMES = ["fixed", "needs_you", "no_fix"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export async function closeProblem(id: number, status: Outcome, note: string, commit: string): Promise<boolean> {
  const r = await q(
    `update app_problems set status = $2, fix_note = $3, fix_commit = $4, decided_at = now() where id = $1 and status = 'open' returning id`,
    [id, status, note, commit],
  );
  return r.length > 0;
}

// ---------------- the dashboard ----------------
export type Person = { id: number; name: string; team: string; used: number; of: number; pct: number | null; before: number | null; last: string | null; now: boolean; strip: (boolean | null)[] };
export type Problem = {
  id: number; kind: Kind; screen: string; message: string; status: "open" | Outcome; first_at: string; last_at: string; reopened: number;
  fix_note: string; fix_commit: string; decided_at: string | null; times: number; who: string[]; unknown: number; devices: string;
};

export async function activity(days: 7 | 30) {
  const now = today();
  const from = addDays(now, 1 - days);
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, 1 - days);
  const [members, use, trend, screens, first, problems, agent] = await Promise.all([
    q(
      `select m.id, m.name, coalesce(t.name, '') as team, m.last_seen_at::text as last, (coalesce(m.decided_at, m.created_at))::date::text as joined
       from members m left join players p on p.id = m.player_id left join teams t on t.id = p.team_id where m.status = 'approved' order by m.name`,
    ),
    q(
      `select member_id, count(distinct day) filter (where day >= $2::date)::int as used,
              count(distinct day) filter (where day < $2::date)::int as before, max(last_at)::text as last,
              max(last_at) > now() - interval '5 minutes' as now,
              string_agg(distinct day::text, ',') filter (where day >= $2::date) as days
       from app_usage where day >= $1::date group by member_id`,
      [prevFrom, from],
    ),
    q(
      `select u.day::text as day, count(distinct u.member_id)::int as n from app_usage u join members m on m.id = u.member_id and m.status = 'approved'
       where u.day >= $1::date group by u.day`,
      [from],
    ),
    q(
      `select screen, count(distinct member_id)::int as people, sum(views)::int as views from app_usage
       where day >= $1::date group by screen order by people desc, views desc limit 8`,
      [from],
    ),
    q("select min(day)::text as d from app_usage"),
    q(
      `select p.id, p.kind, p.screen, p.message, p.status, p.first_at::text as first_at, p.last_at::text as last_at, p.reopened, p.fix_note, p.fix_commit,
              p.decided_at::text as decided_at, count(h.id)::int as times, count(h.id) filter (where h.member_id is null)::int as unknown,
              coalesce(string_agg(distinct m.name, '|' order by m.name), '') as who, coalesce(string_agg(distinct h.device, ', '), '') as devices
       from app_problems p left join app_problem_hits h on h.problem_id = p.id left join members m on m.id = h.member_id
       where p.last_at > now() - interval '90 days' or p.decided_at > now() - interval '90 days'
       group by p.id order by greatest(p.last_at, p.decided_at) desc limit 100`,
    ),
    q("select value from settings where name = 'agent_seen'"),
  ]);
  const start = (first[0]?.d as string | null) ?? now;
  const by = new Map(use.map((u) => [u.member_id as number, u]));
  const dates = Array.from({ length: days }, (_, i) => addDays(from, i));
  const people: Person[] = members.map((m) => {
    const u = by.get(m.id);
    const since = m.joined > start ? m.joined : start;
    const cur = shareOfDays(u?.used ?? 0, from, now, since);
    const on = new Set(String(u?.days ?? "").split(","));
    const old = shareOfDays(u?.before ?? 0, prevFrom, prevTo, since);
    return { id: m.id, name: m.name, team: m.team, used: u?.used ?? 0, of: cur?.of ?? 0, pct: cur?.pct ?? null, before: old?.pct ?? null, last: u?.last ?? m.last, now: Boolean(u?.now), strip: dates.map((d) => (on.has(d) ? true : d < since ? null : false)) };
  });
  people.sort((a, b) => Number(b.now) - Number(a.now) || (b.pct ?? 0) - (a.pct ?? 0) || a.name.localeCompare(b.name));
  const perDay = new Map(trend.map((t) => [t.day as string, t.n as number]));
  const line = dates.map((day) => ({ day, n: day < start ? null : (perDay.get(day) ?? 0) }));
  const ids = new Set(members.map((m) => m.id as number));
  const members2 = use.filter((u) => ids.has(u.member_id));
  return {
    start,
    people,
    line,
    screens: screens as { screen: string; people: number; views: number }[],
    total: members.length,
    active: members2.filter((u) => u.used > 0).length,
    activeBefore: start <= prevTo ? members2.filter((u) => u.before > 0).length : null,
    problems: problems.map((p) => ({ ...p, who: p.who ? String(p.who).split("|") : [] })) as unknown as Problem[],
    agentSeen: (agent[0]?.value as string | undefined) ?? null,
  };
}
