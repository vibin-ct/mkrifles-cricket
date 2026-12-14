"use client";

import { useEffect, useRef, useState } from "react";
import { playerOptions, updateMember } from "@/app/actions";

export type PlayerOpt = { id: number; name: string; team: string };
type Flags = { is_captain: boolean; is_nets: boolean; is_admin: boolean };

/** Captain / Nets manager / Admin switches. When the admin hasn't typed their password in the last 15 minutes,
 *  a password box shows on the form itself: always (pw="always"), or once any switch is ticked (pw="roles"). */
export function Roles({ m, pw }: { m?: Flags; pw?: "always" | "roles" }) {
  const [any, setAny] = useState(Boolean(m?.is_captain || m?.is_nets || m?.is_admin));
  const onChange = (e: React.ChangeEvent<HTMLFieldSetElement>) =>
    setAny([...e.currentTarget.querySelectorAll<HTMLInputElement>("input[type=checkbox]")].some((b) => b.checked));
  const box = (name: string, label: string, help: string, on?: boolean) => (
    <label className="flex items-center gap-3 rounded-xl px-1 py-1.5">
      <input type="checkbox" name={name} defaultChecked={on} className="h-5 w-5 accent-[#14B8A6]" />
      <span className="flex-1">
        <span className="block text-[15px] font-semibold">{label}</span>
        <span className="block text-[13px] text-club-muted">{help}</span>
      </span>
    </label>
  );
  const ask = pw === "always" || (pw === "roles" && any);
  return (
    <>
      <fieldset className="flex flex-col" onChange={onChange}>
        <legend className="label">Access</legend>
        <div className="flex items-center gap-3 rounded-xl px-1 py-1.5 opacity-70">
          <input type="checkbox" checked disabled aria-label="Player (everyone)" className="h-5 w-5 accent-[#14B8A6]" />
          <span className="flex-1">
            <span className="block text-[15px] font-semibold">Player</span>
            <span className="block text-[13px] text-club-muted">My Club, Fixtures, Me (everyone gets this)</span>
          </span>
        </div>
        {box("captain", "Captain", "Team: match days, Pick XI", m?.is_captain)}
        {box("nets", "Nets manager", "Nets: sessions, attendance, payments", m?.is_nets)}
        {box("admin", "Admin", "Everything, including approving members", m?.is_admin)}
      </fieldset>
      {ask && (
        <div>
          <label className="label">Your password (needed to change access)</label>
          <input type="password" name="confirm_password" required autoComplete="current-password" maxLength={200} className="field" aria-label="Your password" />
        </div>
      )}
    </>
  );
}

/** Player picker; fetches the club's player list the first time it's shown. */
export function PlayerPick({ selected, current }: { selected: number | null; current?: PlayerOpt | null }) {
  const [players, setPlayers] = useState<PlayerOpt[] | null>(null);
  useEffect(() => {
    playerOptions().then(setPlayers, () => setPlayers([]));
  }, []);
  // Until the list arrives, keep the current link so saving early changes nothing.
  const list = players ?? (current ? [current] : []);
  return (
    <div>
      <label className="label">Which player is this? (connects their login to their nets, payments and matches)</label>
      <select key={players ? "all" : "loading"} name="player_id" defaultValue={selected ?? ""} className="field">
        <option value="">{players ? "Not linked" : current ? "Not linked" : "Loading players…"}</option>
        {list.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} · {p.team}
          </option>
        ))}
      </select>
    </div>
  );
}

/** A member's edit form, drawn only when its row is opened (each one carries the whole player list). */
export function MemberEdit({ m, current, needPw, name, teams }: { m: Flags & { id: number; player_id: number | null }; current: PlayerOpt | null; needPw: boolean; name: string; teams: TeamOpt[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const d = ref.current?.closest("details");
    if (!d) return setOpen(true);
    const on = () => d.open && setOpen(true);
    on();
    d.addEventListener("toggle", on);
    return () => d.removeEventListener("toggle", on);
  }, []);
  return (
    <div ref={ref}>
      {open && (
        <form action={updateMember} className="flex flex-col gap-3">
          <input type="hidden" name="id" value={m.id} />
          {/* Linked: shows the player with Change. Not linked: the list, plus "add as a new player". */}
          <ApprovePick guess={current} name={name} teams={teams} start={current ? undefined : "pick"} />
          <Roles m={m} pw={needPw ? "always" : undefined} />
          <button className="btn-primary">Save</button>
        </form>
      )}
    </div>
  );
}

export type TeamOpt = { id: number; name: string };

/** Approval card's player link. Name matches a player: that player is suggested. No match: "New player" in a
 *  chosen team, created on Approve. Either way the admin can switch to picking any player from the list. */
export function ApprovePick({ guess, name, teams, start }: { guess: PlayerOpt | null; name: string; teams: TeamOpt[]; start?: "pick" }) {
  const [mode, setMode] = useState<"guess" | "new" | "pick">(start ?? (guess ? "guess" : teams.length ? "new" : "pick"));
  const label = <span className="label">Which player is this? (connects their login to their nets, payments and matches)</span>;
  const link = (to: typeof mode, text: string) => (
    <button type="button" onClick={() => setMode(to)} className="text-[14px] font-semibold text-club">
      {text}
    </button>
  );
  if (mode === "pick")
    return (
      <div className="flex flex-col gap-1.5">
        <PlayerPick selected={guess?.id ?? null} current={guess} />
        {teams.length > 0 && <div>{link("new", `Not in the list? Add ${name} as a new player`)}</div>}
      </div>
    );
  if (mode === "new")
    return (
      <div className="flex flex-col gap-1.5">
        {label}
        <input type="hidden" name="player_id" value="new" />
        <div className="flex flex-col gap-2 rounded-xl bg-club/[0.06] px-3 py-2.5">
          <span className="text-[15px]">
            New player: <b>{name}</b>
          </span>
          <select name="new_team" defaultValue={teams[0]?.id} aria-label="Team for the new player" className="field">
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                Add to {t.name}
              </option>
            ))}
          </select>
        </div>
        <div>{link("pick", "Already a player? Choose from the list")}</div>
      </div>
    );
  return (
    <div>
      {label}
      <input type="hidden" name="player_id" value={guess?.id ?? ""} />
      <div className="flex items-center gap-2 rounded-xl bg-club/[0.06] px-3 py-2.5">
        <span className="flex-1 text-[15px]">{guess ? `${guess.name} · ${guess.team}` : "Not linked"}</span>
        {link("pick", "Change")}
      </div>
    </div>
  );
}
