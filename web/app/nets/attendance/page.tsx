import Link from "next/link";
import { deleteSession } from "@/app/actions";
import ConfirmSubmit from "@/components/ConfirmSubmit";
import AttendanceEditor from "@/components/AttendanceEditor";
import QuerySelect from "@/components/QuerySelect";
import Shell from "@/components/Shell";
import { Lock, Pencil, Trash } from "@/components/Icons";
import { Empty, Pill } from "@/components/ui";
import { requireArea } from "@/lib/auth";
import { q } from "@/lib/db";
import { allRows, getSessions, getTeams, pickTeam, summarise } from "@/lib/data";
import { driveReady } from "@/lib/export";
import { dayLabel, money, whenLabel } from "@/lib/format";

export default async function AttendancePage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const [teams] = await Promise.all([getTeams(), requireArea("nets", "/nets/attendance")]);
  const team = pickTeam(teams, sp.team);
  if (!team)
    return (
      <Shell section="nets" active="/nets/attendance">
        <Empty>No teams yet. An admin can add one in Admin › Teams.</Empty>
      </Shell>
    );
  const sessions = await getSessions(team.id);
  const qs = `?team=${team.id}`;
  const s = sessions.find((x) => String(x.id) === sp.s) ?? sessions[0];
  if (!s)
    return (
      <Shell section="nets" active="/nets/attendance" qs={qs}>
        <Empty>
          No sessions yet. <Link className="font-semibold text-club underline" href={`/nets/session${qs}`}>Create one</Link>.
        </Empty>
      </Shell>
    );

  const edit = sp.edit === "1";
  const [rows, all, others, replies] = await Promise.all([
    q(
      `select sp.id, p.name, coalesce(sp.attended, false) as attended, coalesce(sp.paid, false) as paid,
              coalesce(sp.amount_paid, 0)::float8 as amount, sp.paid_date::text as paid_date,
              r.reply, sp.attended_by, sp.paid_by
       from session_players sp join players p on p.id = sp.player_id
       left join session_replies r on r.session_id = sp.session_id and r.player_id = sp.player_id
       where sp.session_id = $1 order by p.name`,
      [s.id],
    ),
    allRows(team.id, { sessionId: s.id }),
    // Every active club player not in this session yet, for "Add a player who came". This team first.
    q(
      `select p.id, p.name, t.name as team from players p join teams t on t.id = p.team_id
       where p.active and not exists (select 1 from session_players sp where sp.session_id = $2 and sp.player_id = p.id)
       order by (p.team_id = $1) desc, t.name, p.name`,
      [team.id, s.id],
    ),
    // Players' replies: who said available / not, and how many in the team haven't answered.
    q(
      `select (select count(*) from session_replies where session_id = $1 and reply = 'in')::int as yes,
              (select count(*) from session_replies where session_id = $1 and reply = 'out')::int as no,
              (select string_agg(p.name, ', ' order by p.name) from session_replies r join players p on p.id = r.player_id
                where r.session_id = $1 and r.reply = 'out') as "noNames",
              (select count(*) from players p where p.team_id = $2 and p.active
                and not exists (select 1 from session_replies r where r.session_id = $1 and r.player_id = p.id))::int as waiting`,
      [s.id, team.id],
    ),
  ]);
  const rep = replies[0] as { yes: number; no: number; noNames: string | null; waiting: number };
  const card = summarise(s, all);
  const locked = card.completed && !edit;

  return (
    <Shell section="nets" active="/nets/attendance" qs={qs}>
      {teams.length > 1 && (
        <QuerySelect name="team" label="Team" value={team.id} options={teams.map((t) => ({ value: t.id, label: t.name }))} reset={["s", "edit"]} />
      )}
      <section className="glass flex flex-col gap-2.5 px-4 py-3.5">
        <div>
          <label htmlFor="qs-s" className="text-[13px] font-semibold text-club-muted">Session</label>
          <SessionPicker value={s.id} options={sessions.map((x) => ({ value: x.id, label: `${whenLabel(x.session_date, x.start_time, x.end_time)}${x.venue ? ` · ${x.venue}` : ""}` }))} />
          <div className="mt-1 text-[13px] text-club-muted">
            {s.fee ? (
              <>
                Default fee <strong className="text-club">{money(s.fee)}</strong> · set when the session was created ·{" "}
              </>
            ) : (
              <>
                <strong className="text-club">Free session</strong> ·{" "}
              </>
            )}
            <Link href={`/nets/session?id=${s.id}`} className="font-semibold text-club underline-offset-2 hover:underline">
              Edit details
            </Link>
          </div>
        </div>
        <div>
          {card.completed ? (
            <Pill kind="paid">{locked ? "Completed · locked" : "Completed · editing"}</Pill>
          ) : card.upcoming ? (
            <Pill kind="teal">Upcoming</Pill>
          ) : card.owed ? (
            <Pill kind="due">{`${card.owed} still to pay`}</Pill>
          ) : (
            <Pill kind="grey">Attendance not marked</Pill>
          )}
        </div>
      </section>

      {rep.yes + rep.no > 0 && (
        <section className="glass flex flex-col gap-1 px-4 py-3">
          <div className="text-[15px] font-semibold">
            Replies: {rep.yes} available · {rep.no} not · {rep.waiting} no reply
          </div>
          <p className="text-[13px] text-club-muted">
            Players who said available are added to the list below.{rep.noNames ? ` Not available: ${rep.noNames}.` : ""}
          </p>
        </section>
      )}
      {locked && (
        <div className="glass flex items-center gap-3 px-4 py-3">
          <Lock className="h-5 w-5 shrink-0 text-club" />
          <p className="flex-1 text-[15px]">Everyone who came has paid, so this session is locked.</p>
          <Link href={`/nets/attendance?team=${team.id}&s=${s.id}&edit=1`} className="btn-ghost min-h-[40px] px-3 text-[15px]">
            <Pencil className="h-4 w-4" /> Edit
          </Link>
        </div>
      )}
      <AttendanceEditor
        key={`${s.id}-${locked}`}
        sid={s.id}
        fee={s.fee}
        date={s.session_date}
        rows={rows as never}
        others={others as never}
        locked={locked}
        driveReady={driveReady()}
        returnTo={`/nets/attendance?team=${team.id}&s=${s.id}`}
      />

      <form action={deleteSession} className="flex justify-center">
        <input type="hidden" name="id" value={s.id} />
        <input type="hidden" name="team" value={team.id} />
        <ConfirmSubmit
          message={`Delete the session on ${dayLabel(s.session_date)}${s.venue ? ` at ${s.venue}` : ""}?

Its attendance and payment records are deleted too. This can't be undone.`}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 text-[15px] font-semibold text-club-red transition hover:bg-club-red/10 active:scale-[.97]"
        >
          <Trash className="h-[18px] w-[18px]" /> Delete this session
        </ConfirmSubmit>
      </form>
    </Shell>
  );
}

function SessionPicker({ value, options }: { value: number; options: { value: number; label: string }[] }) {
  return (
    <div className="[&_label]:sr-only [&_select]:mt-1 [&_select]:h-auto [&_select]:border-0 [&_select]:bg-transparent [&_select]:p-0 [&_select]:text-base [&_select]:font-bold">
      <QuerySelect name="s" label="Session" value={value} options={options} reset={["edit"]} />
    </div>
  );
}
