import { Suspense } from "react";
import {
  addPlayer,
  addTeam,
  addTournament,
  changePassword,
  deleteTeam,
  removeClubRow,
  removePlayer,
  removeTournament,
  renameClub,
  renameTeam,
  setLock,
  setTeamLock,
  updatePlayer,
  updateTournament,
} from "@/app/actions";
import ConfirmSubmit from "@/components/ConfirmSubmit";
import ScrollToSection from "@/components/ScrollToSection";
import Shell from "@/components/Shell";
import { Ball, Bat, Lock, Pencil, Plus, Trash, Unlock } from "@/components/Icons";
import { Pill } from "@/components/ui";
import { getSettings, lockOn, requireArea } from "@/lib/auth";
import { q } from "@/lib/db";
import { getTeams, getTournaments, type Team } from "@/lib/data";

const ROLE_NAME: Record<string, string> = { bat: "Batter", ball: "Bowler", both: "All-rounder" };
const JUMP = [
  { id: "teams", label: "Teams" },
  { id: "players", label: "Players" },
  { id: "tournaments", label: "Tournaments" },
  { id: "access", label: "Passwords" },
];

type PlayerRow = { id: number; team_id: number; team: string; name: string; contact: string; active: boolean; role: string };

export default async function AdminPage() {
  await requireArea("admin", "/admin");
  const [teams, tours, cfg, players, counts] = await Promise.all([
    getTeams(),
    getTournaments(),
    getSettings(),
    q(
      `select p.id, p.team_id, t.name as team, p.name, coalesce(p.contact, '') as contact, coalesce(p.active, true) as active,
              coalesce(p.role, '') as role
       from players p join teams t on t.id = p.team_id order by coalesce(p.active, true) desc, t.name, p.name`,
    ) as Promise<PlayerRow[]>,
    q("select team_id, count(*)::int as n from players where coalesce(active, true) group by team_id"),
  ]);
  const perTeam = new Map(counts.map((r) => [r.team_id as number, r.n as number]));
  const unlocked = new Set((cfg.teams_unlocked ?? "").split(",").filter(Boolean).map(Number)); // teams allowed to be removed
  const active = players.filter((p) => p.active).length;

  return (
    <Shell section="admin">
      <Suspense>
        <ScrollToSection />
      </Suspense>
      <nav className="glass flex gap-1 overflow-x-auto rounded-[14px] p-1" aria-label="Jump to">
        {JUMP.map((j) => (
          <a key={j.id} href={`#${j.id}`} className="flex h-9 flex-1 items-center justify-center whitespace-nowrap rounded-[10px] px-2 text-[15px] font-semibold text-club-ink2 transition hover:bg-white/60">
            {j.label}
          </a>
        ))}
      </nav>

      {/* ---------- Teams ---------- */}
      <section id="teams" className="glass scroll-mt-4 overflow-hidden">
        <Head title="Teams" addLabel="Add team">
          <form action={addTeam} className="flex gap-2 px-4 pb-4">
            <input name="name" required placeholder="Team name, e.g. 3rd XI" aria-label="New team name" className="field flex-1" />
            <button className="btn-primary">Add</button>
          </form>
        </Head>
        {cfg.club_row !== "off" && (
          <Row
            title={cfg.club_name || "MK Rifles CC"}
            right={<Pill kind="paid">Club</Pill>}
            editLabel="Edit club name"
            extra={
              <form action={removeClubRow}>
                <ConfirmSubmit
                  message={`Remove the club name "${cfg.club_name || "MK Rifles CC"}" from this list?

It's only the club's name: no teams, players or history are deleted.`}
                  label="Remove club name"
                  className={iconBtn + " hover:bg-club-red/10 hover:text-club-red"}
                >
                  <Trash className="h-[19px] w-[19px]" />
                </ConfirmSubmit>
              </form>
            }
            edit={
              <form action={renameClub} className="flex gap-2">
                <input name="name" required defaultValue={cfg.club_name || "MK Rifles CC"} aria-label="Club name" className="field flex-1" />
                <button className="btn-primary">Save</button>
              </form>
            }
          />
        )}
        {teams.map((t) => {
          const n = perTeam.get(t.id) ?? 0;
          const open = unlocked.has(t.id);
          return (
            <Row
              key={t.id}
              title={t.name}
              right={<span className="whitespace-nowrap text-[15px] text-club-muted">{n} players</span>}
              editLabel={`Edit ${t.name}`}
              wideExtra={open}
              extra={
                <div className="flex items-center">
                  {open && (
                    <form action={deleteTeam}>
                      <input type="hidden" name="id" value={t.id} />
                      <ConfirmSubmit
                        message={`Remove the team "${t.name}"?

A team can only be removed when it has no players, sessions or match days. Move or remove those first.`}
                        label={`Remove ${t.name}`}
                        className={iconBtn + " text-club-red hover:bg-club-red/10"}
                      >
                        <Trash className="h-[19px] w-[19px]" />
                      </ConfirmSubmit>
                    </form>
                  )}
                  <form action={setTeamLock}>
                    <input type="hidden" name="id" value={t.id} />
                    <input type="hidden" name="lock" value={open ? "1" : "0"} />
                    {open ? (
                      <button aria-label={`Lock ${t.name}`} title="Lock again" className={iconBtn + " text-club-red hover:bg-club/5"}>
                        <Unlock className="h-[19px] w-[19px]" />
                      </button>
                    ) : (
                      <ConfirmSubmit
                        message={`Unlock "${t.name}" so it can be removed?

Teams stay locked so they can't be deleted by mistake.`}
                        label={`Unlock ${t.name} to remove it`}
                        className={iconBtn + " hover:bg-club/5"}
                      >
                        <Lock className="h-[19px] w-[19px]" />
                      </ConfirmSubmit>
                    )}
                  </form>
                </div>
              }
              edit={
                <form action={renameTeam} className="flex gap-2">
                  <input type="hidden" name="id" value={t.id} />
                  <input name="name" required defaultValue={t.name} aria-label="Team name" className="field flex-1" />
                  <button className="btn-primary">Save</button>
                </form>
              }
            />
          );
        })}
      </section>

      {/* ---------- Add player ---------- */}
      {teams.length > 0 && (
        <form action={addPlayer} className="glass flex flex-col gap-3 p-4">
          <h2 className="h2">Add player</h2>
          <input name="name" required placeholder="Full name" aria-label="Full name" className="field" />
          <div className="grid grid-cols-2 gap-2.5">
            <TeamSelect teams={teams} />
            <input name="contact" placeholder="Phone (optional)" aria-label="Phone" inputMode="tel" className="field" />
          </div>
          <RolePicker value="both" />
          <button className="btn-primary">Add player</button>
        </form>
      )}

      {/* ---------- Players ---------- */}
      <section id="players" className="glass scroll-mt-4 overflow-hidden">
        <div className="flex items-baseline justify-between px-4 pb-2 pt-4">
          <h2 className="h2">Players</h2>
          <span className="text-[15px] text-club-muted">{active} active</span>
        </div>
        {players.length === 0 && <p className="px-4 pb-4 text-[15px] text-club-muted">No players yet.</p>}
        {players.map((p) => (
          <Row
            key={p.id}
            muted={!p.active}
            title={
              <span className="flex items-center gap-1.5">
                <span className="truncate">{p.name}</span>
                {!p.active && <Pill kind="grey">Retired</Pill>}
              </span>
            }
            sub={`${p.team}${p.role ? ` · ${ROLE_NAME[p.role]}` : ""}`}
            editLabel={`Edit ${p.name}`}
            extra={
              <form action={removePlayer}>
                <input type="hidden" name="id" value={p.id} />
                <input type="hidden" name="team_id" value={p.team_id} />
                <ConfirmSubmit
                  message={`Delete ${p.name}? If they have sessions or matches they're retired instead, so their history is kept.`}
                  label={`Delete ${p.name}`}
                  className={iconBtn + " hover:bg-club-red/10 hover:text-club-red"}
                >
                  <Trash className="h-[19px] w-[19px]" />
                </ConfirmSubmit>
              </form>
            }
            edit={
              <form action={updatePlayer} className="flex flex-col gap-2.5">
                <input type="hidden" name="id" value={p.id} />
                <input name="name" required defaultValue={p.name} aria-label="Name" className="field" />
                <div className="grid grid-cols-2 gap-2.5">
                  <TeamSelect teams={teams} value={p.team_id} />
                  <input name="contact" defaultValue={p.contact} placeholder="Phone (optional)" aria-label="Phone" inputMode="tel" className="field" />
                </div>
                <RolePicker value={p.role} />
                <label className="flex items-center gap-2.5 text-[15px] font-medium">
                  <input type="checkbox" name="active" defaultChecked={p.active} className="h-5 w-5 accent-club" />
                  Active (shows in new sessions and Pick XI)
                </label>
                <button className="btn-primary">Save</button>
              </form>
            }
          />
        ))}
      </section>

      {/* ---------- Tournaments ---------- */}
      <section id="tournaments" className="glass scroll-mt-4 overflow-hidden">
        <Head title="Tournaments" addLabel="Add">
          <form action={addTournament} className="flex flex-col gap-2 px-4 pb-4">
            <div className="grid grid-cols-[2fr_1fr] gap-2">
              <input name="name" required placeholder="Tournament name" aria-label="Tournament name" className="field" />
              <input name="season" placeholder={String(new Date().getFullYear())} aria-label="Season" className="field" />
            </div>
            <button className="btn-primary">Add tournament</button>
          </form>
        </Head>
        {tours.length === 0 && <p className="px-4 pb-4 text-[15px] text-club-muted">No tournaments yet.</p>}
        {tours.map((t) => (
          <Row
            key={t.id}
            muted={!t.active}
            title={t.name}
            right={<Pill kind={t.active ? "paid" : "grey"}>{`${t.season ? `${t.season} · ` : ""}${t.active ? "Active" : "Inactive"}`}</Pill>}
            editLabel={`Edit ${t.name}`}
            edit={
              <div className="flex flex-col gap-2">
                <form action={updateTournament} className="flex flex-col gap-2">
                  <input type="hidden" name="id" value={t.id} />
                  <div className="grid grid-cols-[2fr_1fr] gap-2">
                    <input name="name" defaultValue={t.name} required aria-label="Name" className="field" />
                    <input name="season" defaultValue={t.season} placeholder="Season" aria-label="Season" className="field" />
                  </div>
                  <label className="flex items-center gap-2.5 text-[15px] font-medium">
                    <input type="checkbox" name="active" defaultChecked={t.active} className="h-5 w-5 accent-club" /> Active (captains can pick it)
                  </label>
                  <button className="btn-primary">Save</button>
                </form>
                <form action={removeTournament} className="self-end">
                  <input type="hidden" name="id" value={t.id} />
                  <ConfirmSubmit message={`Delete ${t.name}? If it has match days it's made inactive instead.`} className={delBtn}>
                    Delete tournament
                  </ConfirmSubmit>
                </form>
              </div>
            }
          />
        ))}
      </section>

      {/* ---------- Passwords ---------- */}
      <Access cfg={cfg} />
    </Shell>
  );
}

const iconBtn = "flex h-11 w-10 shrink-0 items-center justify-center rounded-xl text-club-ink2 transition hover:bg-white/60";
const delBtn = "min-h-[40px] rounded-xl px-3 text-[15px] font-semibold text-club-red transition hover:bg-club-red/10";

/** Section header with a "+ Add" button that opens the add form below it. */
function Head({ title, addLabel, children }: { title: string; addLabel: string; children: React.ReactNode }) {
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-center justify-between px-4 pb-3 pt-4 [&::-webkit-details-marker]:hidden">
        <h2 className="h2">{title}</h2>
        <span className="btn-ghost min-h-[38px] px-3 text-[15px] group-open:bg-club group-open:text-onclub">
          <Plus className="h-4 w-4 transition group-open:rotate-45" /> <span className="group-open:hidden">{addLabel}</span>
          <span className="hidden group-open:inline">Close</span>
        </span>
      </summary>
      {children}
    </details>
  );
}

/** A list row; the pencil opens an edit panel under it. `extra` sits beside the pencil (e.g. delete). */
function Row({
  title,
  sub,
  right,
  edit,
  editLabel,
  extra,
  wideExtra = false,
  muted = false,
}: {
  title: React.ReactNode;
  sub?: string;
  right?: React.ReactNode;
  edit: React.ReactNode;
  editLabel: string;
  extra?: React.ReactNode;
  wideExtra?: boolean; // two buttons on the right instead of one
  muted?: boolean;
}) {
  return (
    <div className="relative border-t border-club/10">
      <details className="group">
        <summary className={`flex min-h-[56px] cursor-pointer list-none items-center gap-2.5 pl-4 ${extra ? (wideExtra ? "pr-[92px]" : "pr-[52px]") : "pr-1.5"} [&::-webkit-details-marker]:hidden`}>
          <span className={`min-w-0 flex-1 py-2 ${muted ? "opacity-60" : ""}`}>
            <span className="block truncate text-[17px] font-semibold">{title}</span>
            {sub && <span className="block truncate text-[13px] text-club-muted">{sub}</span>}
          </span>
          {right}
          <span className={`${iconBtn} group-open:bg-club/10 group-open:text-club`} aria-label={editLabel} role="img">
            <Pencil className="h-[19px] w-[19px]" />
          </span>
        </summary>
        <div className="animate-rise px-4 pb-4 pt-1">{edit}</div>
      </details>
      {extra && <div className="absolute right-1.5 top-[6px]">{extra}</div>}
    </div>
  );
}

function TeamSelect({ teams, value }: { teams: Team[]; value?: number }) {
  return (
    <select name="team_id" defaultValue={value ?? teams[0]?.id} aria-label="Team" className="field">
      {teams.map((t) => (
        <option key={t.id} value={t.id}>
          {t.name}
        </option>
      ))}
    </select>
  );
}

/** Bat / Ball / All-rounder tiles. Plain radio buttons styled as tiles, so it needs no JavaScript. */
function RolePicker({ value }: { value?: string }) {
  const opts = [
    { k: "bat", label: "Bat", bat: true, ball: false },
    { k: "ball", label: "Ball", bat: false, ball: true },
    { k: "both", label: "All-rounder", bat: true, ball: true },
  ];
  return (
    <fieldset>
      <legend className="label">Plays as</legend>
      <div className="grid grid-cols-3 gap-2">
        {opts.map((o) => (
          <label
            key={o.k}
            className="group/r flex h-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-[14px] border-[1.5px] border-club/20 bg-white/70 text-[13px] font-semibold text-club-ink2 transition active:scale-[.97] has-[:checked]:border-club has-[:checked]:bg-club has-[:checked]:text-onclub has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-club/40"
          >
            <input type="radio" name="role" value={o.k} defaultChecked={value === o.k} className="sr-only" />
            <span className="flex gap-0.5">
              {o.bat && (
                <>
                  <Bat className="h-5 w-5 group-has-[:checked]/r:hidden" />
                  <Bat className="hidden h-5 w-5 group-has-[:checked]/r:block" color="currentColor" />
                </>
              )}
              {o.ball && (
                <>
                  <Ball className="h-5 w-5 group-has-[:checked]/r:hidden" />
                  <Ball className="hidden h-5 w-5 group-has-[:checked]/r:block" color="currentColor" />
                </>
              )}
            </span>
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

async function Access({ cfg }: { cfg: Record<string, string> }) {
  const [netsOn, appOn] = await Promise.all([lockOn("nets", cfg), lockOn("app", cfg)]);
  const areas = [
    { id: "nets", title: "Nets password", help: "Committee members use this for sessions, attendance and payments.", on: netsOn, set: Boolean(cfg.nets_pw) },
    { id: "app", title: "App password", help: "Optional. Asks everyone for a password before they can open the app at all.", on: appOn, set: Boolean(cfg.app_pw) },
  ];
  return (
    <section id="access" className="flex scroll-mt-4 flex-col gap-4">
      <h2 className="h2 px-1 pt-1">Passwords</h2>
      {areas.map((a) => (
        <div key={a.id} className="glass flex flex-col gap-3 p-4">
          <div className="flex items-center gap-2">
            <h3 className="flex-1 text-[17px] font-semibold">{a.title}</h3>
            <Pill kind={a.on ? "paid" : "grey"}>{a.on ? "On" : "Off"}</Pill>
          </div>
          <p className="text-[15px] text-club-muted">{a.help}</p>
          <form action={setLock}>
            <input type="hidden" name="area" value={a.id} />
            <input type="hidden" name="on" value={a.on ? "0" : "1"} />
            <button className={`${a.on ? "btn-ghost" : "btn-primary"} w-full`} disabled={!a.on && !a.set}>
              {a.on ? "Turn off (no password needed)" : "Turn on"}
            </button>
          </form>
          {!a.on && !a.set && <p className="-mt-1 text-[13px] text-club-muted">Set a password first, then turn it on.</p>}
          <PasswordForm area={a.id} label={a.set ? "Change password" : "Set password"} />
        </div>
      ))}
      <div className="glass flex flex-col gap-3 p-4">
        <div className="flex items-center gap-2">
          <h3 className="flex-1 text-[17px] font-semibold">Admin password</h3>
          <Pill kind="paid">Always on</Pill>
        </div>
        <p className="text-[15px] text-club-muted">Protects this screen. If it&apos;s forgotten, the ADMIN_PASSWORD setting on the server still opens Admin.</p>
        <PasswordForm area="admin" label="Change admin password" current />
      </div>
    </section>
  );
}

function PasswordForm({ area, label, current = false }: { area: string; label: string; current?: boolean }) {
  return (
    <details className="rounded-2xl border border-club/10 bg-white/40">
      <summary className="cursor-pointer list-none px-3.5 py-3 text-[15px] font-semibold text-club [&::-webkit-details-marker]:hidden">{label}</summary>
      <form action={changePassword} className="flex flex-col gap-2.5 px-3.5 pb-3.5">
        <input type="hidden" name="area" value={area} />
        {current && <input name="current" type="password" autoComplete="current-password" required placeholder="Current admin password" aria-label="Current admin password" className="field" />}
        <input name="new" type="password" autoComplete="new-password" required minLength={6} placeholder="New password (6+ characters)" aria-label="New password" className="field" />
        <input name="again" type="password" autoComplete="new-password" required minLength={6} placeholder="New password again" aria-label="New password again" className="field" />
        <button className="btn-primary">Save password</button>
      </form>
    </details>
  );
}
