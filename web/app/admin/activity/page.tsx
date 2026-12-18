import Link from "next/link";
import LiveRefresh from "@/components/LiveRefresh";
import Shell from "@/components/Shell";
import TrendBars from "@/components/TrendBars";
import { Card, Pill, SectionTitle } from "@/components/ui";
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
  const now = pctOf(a.active, a.total);
  const before = a.activeBefore == null ? null : pctOf(a.activeBefore, a.total);
  const troubles = open.length + you.length;
  const fixed = done.filter((p) => p.status === "fixed").length;
  const topViews = Math.max(1, ...a.screens.map((s) => s.views));
  const tab = (d: number) =>
    `flex h-9 items-center rounded-[10px] px-3 text-[15px] font-semibold ${d === days ? "bg-club text-onclub" : "text-club-ink2"}`;

  return (
    <Shell section="admin">
      <Card className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="h2">Using it now</h2>
          <LiveRefresh />
        </div>
        {online.length === 0 && <p className="text-[15px] text-club-muted">Nobody in the last 5 minutes.</p>}
        {online.length > 0 && (
          <ul className="flex flex-wrap gap-x-3 gap-y-2.5">
            {online.slice(0, ONLINE).map((p) => (
              <li key={p.id} className="flex w-[58px] flex-col items-center gap-1">
                <Avatar name={p.name} now />
                <span className="w-full truncate text-center text-[12px] text-club-muted" title={p.name}>{p.name.split(" ")[0]}</span>
              </li>
            ))}
            {online.length > ONLINE && <li className="flex h-10 items-center text-[15px] font-semibold text-club-muted">+{online.length - ONLINE} more</li>}
          </ul>
        )}
      </Card>

      <nav className="glass flex gap-1 self-start rounded-[14px] p-1" aria-label="Period">
        <Link href="/admin/activity" scroll={false} aria-current={days === 7 ? "true" : undefined} className={tab(7)}>7 days</Link>
        <Link href="/admin/activity?days=30" scroll={false} aria-current={days === 30 ? "true" : undefined} className={tab(30)}>30 days</Link>
      </nav>

      <Card className="flex items-center gap-4">
        <Ring pct={now} label={`${now}% of members used the app in the ${period}`} />
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-semibold">{a.active} of {a.total} members</h2>
          <p className="text-[15px] text-club-muted">opened the app in the {period}</p>
          <p className="mt-1.5 text-[15px] font-semibold">
            {before == null ? <span className="font-normal text-club-muted">Nothing earlier to compare with yet</span> : <Change by={now - before} text={`from ${before}% the ${days} days before`} />}
          </p>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-2.5">
        <Tile href="#problems" icon={troubles ? "!" : "✓"} tone={troubles ? "red" : "green"} value={troubles} label={troubles === 1 ? "open problem" : "open problems"} />
        <Tile href="#fixes" icon="✓" tone="green" value={fixed} label="fixed in 90 days" />
      </div>
      <p className="-mt-2 px-1 text-[13px] text-club-muted">Counting began on {dayLabel(a.start)}.</p>

      <SectionTitle>Players each day</SectionTitle>
      <Card><TrendBars key={days} line={a.line} /></Card>

      <SectionTitle right={`${used.length} of ${a.total}`}>Who uses it</SectionTitle>
      <Card tight>
        {used.length === 0 && <p className="p-4 text-[15px] text-club-muted">Nobody yet in the {period}.</p>}
        {used.slice(0, SHOW).map((p) => <PersonRow key={p.id} p={p} />)}
        {used.length > SHOW && (
          <details className="border-t border-club/10">
            <summary className="cursor-pointer px-4 py-3.5 text-[15px] font-semibold text-club">Show {used.length - SHOW} more</summary>
            {used.slice(SHOW).map((p) => <PersonRow key={p.id} p={p} />)}
          </details>
        )}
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
      <p className="-mt-2 px-1 text-[13px] text-club-muted">Each block is a day, oldest first: solid means they opened the app. The % counts from when they joined; the arrow compares it with the {days} days before.</p>

      {a.screens.length > 0 && (
        <>
          <SectionTitle right={period}>Most used screens</SectionTitle>
          <Card tight>
            {a.screens.map((s) => (
              <div key={s.screen} className="border-t border-club/10 px-4 py-2.5 first:border-t-0">
                <div className="flex items-baseline justify-between gap-3 text-[15px]">
                  <span className="font-medium">{s.screen}</span>
                  <span className="text-[13px] tabular-nums text-club-muted">{plural(s.people, "member")} · {plural(s.views, "view")}</span>
                </div>
                <div aria-hidden className="mt-1.5 h-2 rounded-r-[4px] bg-club" style={{ width: `${Math.max(2, (s.views / topViews) * 100)}%` }} />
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

/** Players shown before "Show more". */
const SHOW = 8;
/** Players shown as using it now before "+N more". */
const ONLINE = 9;

/** The player's initials in a circle; a dot when they are using the app now. */
function Avatar({ name, now = false }: { name: string; now?: boolean }) {
  const w = name.trim().split(/\s+/);
  return (
    <span aria-hidden className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-club/15 text-[14px] font-bold text-club">
      {((w[0]?.[0] ?? "") + (w.length > 1 ? w[w.length - 1][0] : "")).toUpperCase()}
      {now && <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-[#22C55E]" />}
    </span>
  );
}

/** Up or down against the period before, in words and an arrow as well as colour. */
function Change({ by, text }: { by: number; text?: string }) {
  const c = by > 0 ? "text-club" : by < 0 ? "text-club-red" : "text-club-muted";
  return (
    <>
      <span className={`tabular-nums ${c}`} aria-label={by > 0 ? `up ${by} points` : by < 0 ? `down ${-by} points` : "no change"}>
        {by > 0 ? `▲ ${by}` : by < 0 ? `▼ ${-by}` : "＝"}
      </span>
      {text && <span className="font-normal text-club-muted"> {text}</span>}
    </>
  );
}

function Ring({ pct, label }: { pct: number; label: string }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label={label} className="h-[104px] w-[104px] shrink-0 text-club">
      <circle cx="50" cy="50" r={r} fill="none" stroke="currentColor" strokeOpacity={0.15} strokeWidth={10} />
      {pct > 0 && (
        <circle cx="50" cy="50" r={r} fill="none" stroke="currentColor" strokeWidth={10} strokeLinecap="round" strokeDasharray={`${(pct / 100) * c} ${c}`} transform="rotate(-90 50 50)" />
      )}
      <text x="50" y="58" textAnchor="middle" className="fill-club-ink text-[23px] font-bold">{pct}%</text>
    </svg>
  );
}

function Tile({ href, icon, tone, value, label }: { href: string; icon: string; tone: "green" | "red"; value: number; label: string }) {
  return (
    <a href={href} className="glass flex items-center gap-3 p-3.5">
      <span aria-hidden className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[18px] font-bold ${tone === "red" ? "bg-club-red/15 text-club-red" : "bg-club/15 text-club"}`}>{icon}</span>
      <span className="min-w-0">
        <span className="block text-[22px] font-bold leading-tight tabular-nums">{value}</span>
        <span className="block text-[13px] text-club-muted">{label}</span>
      </span>
    </a>
  );
}

/** One shape holding every day that matches, so a long list of players stays small. */
const blocks = (strip: (boolean | null)[], want: boolean) => strip.map((on, i) => (on === want ? `M${i * 10} 0h${strip.length > 7 ? 8 : 9.6}v12h-${strip.length > 7 ? 8 : 9.6}z` : "")).join("");

function PersonRow({ p }: { p: Person }) {
  return (
    <div className="flex items-center gap-3 border-t border-club/10 px-4 py-3 first:border-t-0">
      <Avatar name={p.name} now={p.now} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate text-[16px] font-semibold">{p.name}</span>
          <span className="shrink-0 text-[13px] font-semibold">
            {p.before != null && <Change by={(p.pct ?? 0) - p.before} />} <span className="ml-1 text-[17px] font-bold tabular-nums">{p.pct ?? 0}%</span>
          </span>
        </div>
        <svg viewBox={`0 0 ${p.strip.length * 10} 12`} preserveAspectRatio="none" role="img" aria-label={`Opened the app on ${p.used} of ${plural(p.of, "day")}`} className="my-1.5 block h-3 w-full text-club">
          <path d={blocks(p.strip, false)} fill="currentColor" fillOpacity={0.15} />
          <path d={blocks(p.strip, true)} fill="currentColor" />
        </svg>
        <div className="flex justify-between gap-3 text-[13px] text-club-muted">
          <span>{p.used} of {plural(p.of, "day")}</span>
          <span className="shrink-0">{p.now ? "Now" : ago(p.last)}</span>
        </div>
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
