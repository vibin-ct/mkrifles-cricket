import { after } from "next/server";
import { remindersIfDue } from "@/lib/reminders";
import Link from "next/link";
import QuerySelect from "@/components/QuerySelect";
import Shell from "@/components/Shell";
import { Chevron, Lock, Plus } from "@/components/Icons";
import { DateBlock, Empty, Pill, SectionTitle } from "@/components/ui";
import { requireArea } from "@/lib/auth";
import { allRows, getSessions, getTeams, pickTeam, summarise } from "@/lib/data";
import { dd, mon, money, plural } from "@/lib/format";
import { today } from "@/lib/rules";

export default async function SessionsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  await requireArea("nets", "/nets");
  after(() => remindersIfDue().catch(() => {})); // daily match-fee reminders, after the page is sent
  const teams = await getTeams();
  const team = pickTeam(teams, sp.team);
  if (!team)
    return (
      <Shell section="nets" active="/nets">
        <Empty>No teams yet. An admin can add one in Admin › Teams.</Empty>
      </Shell>
    );
  const [sessions, rows] = await Promise.all([getSessions(team.id), allRows(team.id)]);
  const now = today();
  const bySession = new Map<number, typeof rows>();
  for (const r of rows) {
    const list = bySession.get(r.session_id);
    if (list) list.push(r);
    else bySession.set(r.session_id, [r]);
  }
  const cards = sessions.map((s) => summarise(s, bySession.get(s.id) ?? [], now));
  const open = cards.filter((c) => !c.completed);
  const doneList = cards.filter((c) => c.completed);
  const showAll = sp.all === "1";
  const qs = `?team=${team.id}`;

  return (
    <Shell section="nets" active="/nets" qs={qs}>
      <div className="flex items-end gap-2.5">
        {teams.length > 1 && (
          <div className="flex-1">
            <QuerySelect name="team" label="Team" value={team.id} options={teams.map((t) => ({ value: t.id, label: t.name }))} />
          </div>
        )}
        <Link href={`/nets/session${qs}`} className={`btn-primary ${teams.length > 1 ? "" : "w-full"}`}>
          <Plus className="h-[18px] w-[18px]" /> New session
        </Link>
      </div>

      <SectionTitle right="Payments still due">Open</SectionTitle>
      {open.length === 0 && <Empty>Nothing open. Every session is paid up.</Empty>}
      <div className="stagger flex flex-col gap-3">
        {open.map((c) => (
          <div key={c.id} className="glass flex items-center gap-3 py-3 pl-3.5 pr-3">
            <DateBlock mon={mon(c.session_date)} day={dd(c.session_date)} />
            <Link href={`/nets/attendance?team=${team.id}&s=${c.id}`} className="min-w-0 flex-1">
              <div className="truncate text-[17px] font-semibold">{c.venue || "Nets session"}</div>
              <div className="mt-0.5 text-[13px] text-club-muted">
                {plural(c.players, "player")} · {c.fee ? `${money(c.fee)} fee` : "Free session"}
              </div>
              <div className="mt-1.5">
                {c.upcoming ? (
                  <Pill kind="teal">Upcoming</Pill>
                ) : c.owed ? (
                  <Pill kind="due">{`${c.owed} still to pay · ${money(c.due)}`}</Pill>
                ) : (
                  <Pill kind="grey">Attendance not marked</Pill>
                )}
              </div>
            </Link>
            <Link
              href={`/nets/attendance?team=${team.id}&s=${c.id}`}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-club/15 bg-white/70 text-club transition active:scale-95"
              aria-label="Open attendance"
            >
              <Chevron />
            </Link>
          </div>
        ))}
      </div>

      <SectionTitle right="All paid · locked">Completed</SectionTitle>
      {doneList.length === 0 && <Empty>No completed sessions yet.</Empty>}
      <div className="stagger flex flex-col gap-3">
        {(showAll ? doneList : doneList.slice(0, 8)).map((c) => (
          <div key={c.id} className="glass flex items-center gap-3 bg-[rgba(240,242,241,.6)] dark:bg-[rgba(20,26,22,.6)] py-3 pl-3.5 pr-3">
            <DateBlock mon={mon(c.session_date)} day={dd(c.session_date)} muted />
            <Link href={`/nets/attendance?team=${team.id}&s=${c.id}`} className="min-w-0 flex-1 text-club-soft">
              <div className="flex items-center gap-1.5 truncate text-[17px] font-semibold">
                {c.venue || "Nets session"} <Lock className="h-3.5 w-3.5" title="Locked" />
              </div>
              <div className="mt-0.5 text-[13px]">
                {plural(c.came, "player")} · {c.fee || c.got ? `${money(c.got)} collected` : "Free session"}
              </div>
              <div className="mt-1.5">
                <Pill kind="paid">Paid in full</Pill>
              </div>
            </Link>
            {/* Locked: a view chevron, not a pencil. Edit/unlock is inside the session screen. */}
            <Link
              href={`/nets/attendance?team=${team.id}&s=${c.id}`}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-club/15 bg-white/70 text-club-muted transition active:scale-95"
              aria-label="View completed session"
            >
              <Chevron />
            </Link>
          </div>
        ))}
      </div>
      {doneList.length > 8 && !showAll && (
        <Link href={`/nets?team=${team.id}&all=1`} className="btn-ghost">
          Show all {doneList.length} completed sessions
        </Link>
      )}
    </Shell>
  );
}
