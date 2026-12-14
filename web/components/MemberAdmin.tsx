import { decideMember, removeMember, setAccounts, undoReject } from "@/app/actions";
import ConfirmSubmit from "@/components/ConfirmSubmit";
import { ApprovePick, MemberEdit, Roles, type PlayerOpt, type TeamOpt } from "@/components/MemberEdit";
import MemberSearch from "@/components/MemberSearch";
import ResetLink from "@/components/ResetLink";
import { Pill } from "@/components/ui";
import { q } from "@/lib/db";
import { getMember, recentlyConfirmed, type Member } from "@/lib/members";


const ago = (iso: string | null) => {
  if (!iso) return "never";
  const d = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};

export type MemberData = { meId: number | null; needPw: boolean; rows: Member[]; players: PlayerOpt[]; teams: TeamOpt[] };

/** Everything the Approvals and Members sections show, loaded by the Admin page with its other data. */
export async function memberData(): Promise<MemberData> {
  const [me, confirmed, rows, players, teams] = await Promise.all([
    getMember(),
    recentlyConfirmed(),
    q(
      `select m.id, m.email, m.name, m.phone, m.status, m.is_captain, m.is_nets, m.is_admin, m.player_id, p.name as player,
              m.created_at::text as created_at, m.last_seen_at::text as last_seen_at
       from members m left join players p on p.id = m.player_id order by m.status desc, m.name`,
    ) as Promise<Member[]>,
    // Only what the cards show: each linked player, and players whose name matches a waiting request.
    q(
      `select p.id, p.name, t.name as team from players p join teams t on t.id = p.team_id
       where p.id in (select player_id from members where player_id is not null)
          or (coalesce(p.active, true) and lower(p.name) in (select lower(name) from members where status = 'pending'))`,
    ) as Promise<PlayerOpt[]>,
    q("select id, name from teams order by name") as Promise<TeamOpt[]>,
  ]);
  return { meId: me?.id ?? null, needPw: Boolean(me) && !confirmed, rows, players, teams };
}

/** Approvals + Members sections of Admin. */
export function MemberAdmin({ data }: { data: MemberData }) {
  const { meId, needPw, rows, players, teams } = data;
  const pending = rows.filter((m) => m.status === "pending");
  const members = rows.filter((m) => m.status === "approved");
  const rejected = rows.filter((m) => m.status === "rejected");
  const linked = new Set(members.map((m) => m.player_id));
  // Suggest the player whose name matches the request.
  const guess = (name: string) => players.find((p) => p.name.toLowerCase() === name.toLowerCase() && !linked.has(p.id)) ?? null;
  const byId = new Map(players.map((p) => [p.id, p]));

  return (
    <>
      <section id="approvals" className="flex scroll-mt-4 flex-col gap-3">
        <h2 className="h2 flex items-center gap-2 px-1 pt-1">
          Approvals {pending.length > 0 && <Pill kind="due">{pending.length} waiting</Pill>}
        </h2>
        {pending.length === 0 && <p className="glass p-4 text-[15px] text-club-muted">No requests waiting.</p>}
        {pending.map((m) => (
          // Approve and Reject are separate forms, each carrying its own decision, so the choice never
          // depends on which button the browser reports as pressed.
          <div key={m.id} data-member={m.id} className="glass flex flex-col gap-3 p-4">
            <div>
              <div className="text-[17px] font-semibold">{m.name}</div>
              <div className="text-[14px] text-club-muted">
                {m.email}
                {m.phone && ` · ${m.phone}`} · asked {ago(m.created_at)}
              </div>
            </div>
            <form id={`approve-${m.id}`} action={decideMember} className="flex flex-col gap-3">
              <input type="hidden" name="id" value={m.id} />
              <input type="hidden" name="decision" value="approve" />
              <ApprovePick guess={guess(m.name)} name={m.name} teams={teams} />
              <Roles pw={needPw ? "roles" : undefined} />
            </form>
            <div className="grid grid-cols-2 gap-2">
              <form action={decideMember}>
                <input type="hidden" name="id" value={m.id} />
                <input type="hidden" name="decision" value="reject" />
                <ConfirmSubmit message={`Reject ${m.name}? You can undo this under Rejected.`} className="btn-ghost w-full text-[#BE123C] dark:text-[#FB7185]">
                  Reject
                </ConfirmSubmit>
              </form>
              <button form={`approve-${m.id}`} className="btn-primary">Approve</button>
            </div>
          </div>
        ))}
      </section>

      {rejected.length > 0 && (
        <details className="glass -mt-1">
          <summary className="cursor-pointer list-none px-4 py-3 text-[15px] font-semibold text-club-muted [&::-webkit-details-marker]:hidden">
            Rejected · {rejected.length}
          </summary>
          {rejected.map((m) => (
            <form key={m.id} action={undoReject} className="flex items-center gap-3 border-t border-club/10 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-semibold">{m.name}</div>
                <div className="truncate text-[13px] text-club-muted">{m.email}</div>
              </div>
              <input type="hidden" name="id" value={m.id} />
              <button className="btn-ghost h-9 px-3 text-[14px]">Undo</button>
            </form>
          ))}
        </details>
      )}

      <section id="members" className="glass scroll-mt-4 overflow-hidden">
        <h2 className="h2 px-4 pb-1 pt-4">Members · {members.length}</h2>
        {members.length > 1 && <MemberSearch />}
        {members.length === 0 && <p className="px-4 pb-4 text-[15px] text-club-muted">No accounts yet.</p>}
        {members.map((m) => {
          const roles = [m.is_admin && "Admin", m.is_nets && "Nets", m.is_captain && "Captain"].filter(Boolean) as string[];
          return (
            <details key={m.id} data-member={m.id} className="border-t border-club/10">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[16px] font-semibold">
                    {m.name}
                    {meId === m.id && <span className="text-club-muted"> (you)</span>}
                  </div>
                  <div className="truncate text-[13px] text-club-muted">
                    {m.email} · seen {ago(m.last_seen_at)}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {roles.length ? roles.map((r) => <Pill key={r} kind="teal">{r}</Pill>) : <Pill kind="grey">Player</Pill>}
                    {m.player && <Pill kind="grey">{m.player}</Pill>}
                  </div>
                </div>
              </summary>
              <div className="flex flex-col gap-3 px-4 pb-4">
                <MemberEdit m={{ id: m.id, player_id: m.player_id, is_captain: m.is_captain, is_nets: m.is_nets, is_admin: m.is_admin }} current={m.player_id ? byId.get(m.player_id) ?? null : null} needPw={needPw} name={m.name} teams={teams} />
                <ResetLink id={m.id} name={m.name} />
                {meId !== m.id && (
                  <form action={removeMember}>
                    <input type="hidden" name="id" value={m.id} />
                    <ConfirmSubmit message={`Remove ${m.name}? They'll be signed out and need to request access again.`} className="btn-ghost w-full text-[#BE123C] dark:text-[#FB7185]">
                      Remove member
                    </ConfirmSubmit>
                  </form>
                )}
              </div>
            </details>
          );
        })}
      </section>
    </>
  );
}

/** The switch from shared passwords to personal accounts (shown under Passwords). */
export function AccountsSwitch({ on, meAdmin }: { on: boolean; meAdmin: boolean }) {
  return (
    <div className="glass flex flex-col gap-3 p-4">
      <div className="flex items-center gap-2">
        <h3 className="flex-1 text-[17px] font-semibold">Personal accounts only</h3>
        <Pill kind={on ? "paid" : "grey"}>{on ? "On" : "Off"}</Pill>
      </div>
      <p className="text-[15px] text-club-muted">
        {on
          ? "Everyone signs in with their own email and password. The shared passwords below no longer work."
          : "When the committee all have accounts, turn this on. The shared Nets and app passwords then stop working and everyone signs in as themselves."}
      </p>
      <form action={setAccounts}>
        <input type="hidden" name="on" value={on ? "0" : "1"} />
        <button className={`${on ? "btn-ghost" : "btn-primary"} w-full`} disabled={!on && !meAdmin}>
          {on ? "Turn off (shared passwords work again)" : "Turn on"}
        </button>
      </form>
      {!on && !meAdmin && <p className="-mt-1 text-[13px] text-club-muted">Sign in with your own admin account first, so you can&apos;t lock yourself out.</p>}
    </div>
  );
}
