import Link from "next/link";
import LiveRefresh from "@/components/LiveRefresh";
import Shell from "@/components/Shell";
import TrendBars from "@/components/TrendBars";
import { Bar, Card, Metric, Pill, SectionTitle } from "@/components/ui";
import { activity, type Person, type Problem } from "@/lib/activity";
import { ago } from "@/lib/activityrules";
import { requireArea } from "@/lib/auth";
import { dayLabel, plural } from "@/lib/format";
import { today } from "@/lib/rules";

const pctOf = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);
const WHAT: Record<Problem["kind"], string> = {
  save: "A save failed",
  screen: "Something on the screen failed",
  server: "The page couldn't be shown",
  connection: "Connection trouble",
};
const WHEN = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const when = (s: string) => WHEN.format(new Date(s));

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  await requireArea("admin", "/admin/activity");
  const days = (await searchParams).days === "30" ? 30 : 7;
  const a = await activity(days);
  const online = a.people.filter((p) => p.now);
  const used = a.people.filter((p) => p.used > 0);
  const not = a.people.filter((p) => p.used === 0);
  const open = a.problems.filter((p) => p.status === "open" && p.kind !== "connection");
  const you = a.problems.filter((p) => p.status === "needs_you");
  const done = a.problems.filter((p) => p.status === "fixed" || p.status === "no_fix");
  const conn = a.problems.filter((p) => p.status === "open" && p.kind === "connection");
  const period = `last ${days} days`;
  const tab = (d: number) =>
    `flex h-9 items-center rounded-[10px] px-3 text-[15px] font-semibold ${d === days ? "bg-club text-onclub" : "text-club-ink2"}`;

  return (
    <Shell section="admin">
      <Card className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="h2">Using it now</h2>
          <LiveRefresh />
        </div>
        <p className="text-[15px] text-club-muted">{online.length ? online.map((p) => p.name).join(", ") : "Nobody in the last 5 minutes."}</p>
      </Card>

      <nav className="glass flex gap-1 self-start rounded-[14px] p-1" aria-label="Period">
        <Link href="/admin/activity" scroll={false} aria-current={days === 7 ? "true" : undefined} className={tab(7)}>7 days</Link>
        <Link href="/admin/activity?days=30" scroll={false} aria-current={days === 30 ? "true" : undefined} className={tab(30)}>30 days</Link>
      </nav>

      <div className="grid grid-cols-2 gap-2.5">
        <Metric label={`Members using it, ${period}`} value={`${pctOf(a.active, a.total)}%`} />
        <Metric label={`The ${days} days before`} value={a.activeBefore == null ? "—" : `${pctOf(a.activeBefore, a.total)}%`} />
        <a href="#problems"><Metric label="Open problems ›" value={open.length + you.length} tone={open.length + you.length ? "red" : "green"} /></a>
        <a href="#fixes"><Metric label="Fixed in 90 days ›" value={done.filter((p) => p.status === "fixed").length} tone="green" /></a>
      </div>
      <p className="-mt-2 px-1 text-[13px] text-club-muted">
        {a.active} of {a.total} approved members opened the app. Counting began on {dayLabel(a.start)}.
      </p>

      <SectionTitle>Players each day</SectionTitle>
      <Card><TrendBars key={days} line={a.line} /></Card>

      <SectionTitle right={`${used.length} of ${a.total}`}>Who uses it</SectionTitle>
      <Card tight>
        {used.length === 0 && <p className="p-4 text-[15px] text-club-muted">Nobody yet in the {period}.</p>}
        {used.map((p) => <PersonRow key={p.id} p={p} days={days} />)}
        {not.length > 0 && (
          <details className="border-t border-club/10 first:border-t-0">
            <summary className="cursor-pointer px-4 py-3.5 text-[15px] font-semibold text-club">Not opened in the {period} ({not.length})</summary>
            {not.map((p) => (
              <div key={p.id} className="flex items-baseline justify-between gap-3 border-t border-club/10 px-4 py-2.5 text-[15px]">
                <span className="min-w-0 truncate font-medium">{p.name}</span>
                <span className="shrink-0 text-[13px] text-club-muted">{p.last ? `Last seen ${ago(p.last)}` : "Never opened it"}</span>
              </div>
            ))}
          </details>
        )}
      </Card>
      <p className="-mt-2 px-1 text-[13px] text-club-muted">The % is the share of days a player opened the app, counted from when they joined.</p>

      {a.screens.length > 0 && (
        <>
          <SectionTitle right={period}>Most used screens</SectionTitle>
          <Card tight>
            {a.screens.map((s) => (
              <div key={s.screen} className="flex items-baseline justify-between gap-3 border-t border-club/10 px-4 py-2.5 text-[15px] first:border-t-0">
                <span className="font-medium">{s.screen}</span>
                <span className="text-[13px] tabular-nums text-club-muted">{plural(s.people, "member")} · {plural(s.views, "view")}</span>
              </div>
            ))}
          </Card>
        </>
      )}

      <span id="problems" className="-mb-4 scroll-mt-4" />
      <SectionTitle right={a.agentSeen ? `Agent checked ${ago(a.agentSeen)}` : "Agent not started"}>Problems</SectionTitle>
      {you.length + open.length === 0 && <Card><p className="text-[15px] text-club-muted">No open problems.</p></Card>}
      {you.map((p) => <ProblemCard key={p.id} p={p} />)}
      {open.map((p) => <ProblemCard key={p.id} p={p} />)}
      {conn.length > 0 && <Fold title={`Connection trouble (${conn.length})`} note="A lost signal or a slow database. Nothing in the app to fix." list={conn} />}

      <span id="fixes" className="-mb-4 scroll-mt-4" />
      <SectionTitle right="last 90 days">Fix history</SectionTitle>
      {done.length === 0 && <Card><p className="text-[15px] text-club-muted">No fixes yet.</p></Card>}
      {done.map((p) => <ProblemCard key={p.id} p={p} />)}
      <p className="px-1 text-[13px] text-club-muted">Today is {dayLabel(today())}. Times are UK time.</p>
    </Shell>
  );
}

function PersonRow({ p, days }: { p: Person; days: number }) {
  return (
    <div className="flex flex-col gap-1.5 border-t border-club/10 px-4 py-3 first:border-t-0">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-[17px] font-semibold">{p.name}</span>
        <span className="shrink-0 text-[17px] font-bold tabular-nums">{p.pct ?? 0}%</span>
      </div>
      <Bar pct={p.pct ?? 0} />
      <div className="flex justify-between gap-3 text-[13px] text-club-muted">
        <span>{p.used} of {plural(p.of, "day")}{p.before != null && ` · ${p.before}% in the ${days} days before`}</span>
        <span className="shrink-0">{p.now ? "Now" : ago(p.last)}</span>
      </div>
    </div>
  );
}

function Fold({ title, note, list }: { title: string; note: string; list: Problem[] }) {
  return (
    <details className="glass">
      <summary className="cursor-pointer px-4 py-3.5 text-[15px] font-semibold text-club">{title}</summary>
      <p className="px-4 pb-2 text-[13px] text-club-muted">{note}</p>
      {list.map((p) => (
        <div key={p.id} className="border-t border-club/10 px-4 py-2.5 text-[15px]">
          <div className="font-medium">{p.screen} · {plural(p.times, "time")}</div>
          <div className="text-[13px] text-club-muted">{faced(p)} · last {when(p.last_at)}</div>
        </div>
      ))}
    </details>
  );
}

const faced = (p: Problem) => {
  const names = p.who.join(", ");
  return p.unknown ? `${names ? `${names} and ` : ""}someone not signed in` : names || "Nobody on record";
};

const STATE: Record<Problem["status"], { kind: string; label: string }> = {
  open: { kind: "due", label: "Open" },
  needs_you: { kind: "red", label: "Needs you" },
  fixed: { kind: "paid", label: "Fixed" },
  no_fix: { kind: "grey", label: "No fix needed" },
};

function ProblemCard({ p }: { p: Problem }) {
  const row = (label: string, text: React.ReactNode) => (
    <div className="grid grid-cols-[84px_1fr] gap-2 text-[15px]">
      <dt className="text-club-muted">{label}</dt>
      <dd className="min-w-0 break-words">{text}</dd>
    </div>
  );
  return (
    <Card className="flex flex-col gap-2.5">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-[17px] font-semibold">{p.screen}: {WHAT[p.kind].toLowerCase()}</h3>
        <span className="shrink-0"><Pill kind={STATE[p.status].kind}>{STATE[p.status].label}</Pill></span>
      </div>
      <dl className="flex flex-col gap-1.5">
        {row("Who", faced(p))}
        {row("How often", `${plural(p.times, "time")}${p.devices ? ` · ${p.devices}` : ""}`)}
        {row("When", p.times > 1 ? `${when(p.first_at)} to ${when(p.last_at)}` : when(p.last_at))}
        {p.fix_note && p.status !== "open" && row(p.status === "fixed" ? "Fix" : "Agent says", p.fix_note)}
        {p.status === "fixed" && p.decided_at && row("Fixed", `${when(p.decided_at)} · version ${p.fix_commit.slice(0, 7)}`)}
        {p.reopened > 0 && row("Came back", plural(p.reopened, "time"))}
      </dl>
      <details className="text-[13px] text-club-muted">
        <summary className="cursor-pointer font-semibold">Technical detail</summary>
        <p className="mt-1 break-words">{p.message}</p>
      </details>
    </Card>
  );
}
