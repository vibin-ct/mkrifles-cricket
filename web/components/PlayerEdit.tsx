"use client";

import { useEffect, useRef, useState } from "react";
import { updatePlayer } from "@/app/actions";
import { RolePicker, TeamSelect } from "@/components/AdminFields";

type P = { id: number; team_id: number; name: string; contact: string; active: boolean; role: string };

/**
 * A player's edit form, drawn only when its row is opened. Admin lists every player, and sending
 * a full form (with its icons and team list) for each one made the page about 20 KB per player.
 */
export default function PlayerEdit({ p, teams }: { p: P; teams: { id: number; name: string }[] }) {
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
        <form action={updatePlayer} className="flex flex-col gap-2.5">
          <input type="hidden" name="id" value={p.id} />
          <input name="name" required maxLength={100} defaultValue={p.name} aria-label="Name" className="field" />
          <div className="grid grid-cols-2 gap-2.5">
            <TeamSelect teams={teams} value={p.team_id} />
            <input name="contact" maxLength={100} defaultValue={p.contact} placeholder="Phone (optional)" aria-label="Phone" inputMode="tel" className="field" />
          </div>
          <RolePicker value={p.role} />
          <label className="flex items-center gap-2.5 text-[15px] font-medium">
            <input type="checkbox" name="active" defaultChecked={p.active} className="h-5 w-5 accent-club" />
            Active (shows in new sessions and Pick XI)
          </label>
          <button className="btn-primary">Save</button>
        </form>
      )}
    </div>
  );
}
