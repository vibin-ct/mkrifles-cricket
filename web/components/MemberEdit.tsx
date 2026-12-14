"use client";

import { useEffect, useRef, useState } from "react";
import { updateMember } from "@/app/actions";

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

export type TeamOpt = { id: number; name: string };

/** Which team the member plays in. The club is first and is the default for everyone new. */
export function TeamPick({ teams, club, selected }: { teams: TeamOpt[]; club: string; selected?: number | null }) {
  const clubTeam = teams.find((t) => t.name === club);
  const others = teams.filter((t) => t !== clubTeam);
  return (
    <div>
      <label className="label">Team</label>
      <select name="team" defaultValue={selected && selected !== clubTeam?.id ? selected : "club"} className="field">
        <option value="club">{club} (club)</option>
        {others.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** A member's edit form, drawn only when its row is opened (each one carries the whole player list). */
export function MemberEdit({ m, needPw, teams, club, teamId }: { m: Flags & { id: number }; needPw: boolean; teams: TeamOpt[]; club: string; teamId: number | null }) {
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
          <TeamPick teams={teams} club={club} selected={teamId} />
          <Roles m={m} pw={needPw ? "always" : undefined} />
          <button className="btn-primary">Save</button>
        </form>
      )}
    </div>
  );
}
