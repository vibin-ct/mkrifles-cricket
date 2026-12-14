import { Ball, Bat } from "@/components/Icons";

type TeamOpt = { id: number; name: string };

/** Form fields used by Admin's "Add player" and each player's edit form. */
export function TeamSelect({ teams, value }: { teams: TeamOpt[]; value?: number }) {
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
export function RolePicker({ value }: { value?: string }) {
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
