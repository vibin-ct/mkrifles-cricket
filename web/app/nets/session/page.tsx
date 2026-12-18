import Link from "next/link";
import { posInt } from "@/lib/validate";
import SessionForm from "@/components/SessionForm";
import Shell from "@/components/Shell";
import { Back } from "@/components/Icons";
import { Empty } from "@/components/ui";
import { requireArea } from "@/lib/auth";
import { q } from "@/lib/db";
import { getPlayers, getSession, getTeams, pickTeam } from "@/lib/data";
import { today } from "@/lib/rules";

export default async function SessionEditPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const editId = posInt(sp.id);
  const [existing, teams] = await Promise.all([editId ? getSession(editId) : undefined, getTeams(), requireArea("nets", "/nets/session")]);
  const team = existing ? teams.find((t) => t.id === existing.team_id) : pickTeam(teams, sp.team);
  if (!team)
    return (
      <Shell section="nets" active="/nets">
        <Empty>No teams yet. An admin can add one in Admin › Teams.</Empty>
      </Shell>
    );
  const [picked, all] = await Promise.all([existing ? q("select player_id from session_players where session_id = $1", [existing.id]) : [], getPlayers(team.id)]);
  const chosen = picked.map((r) => r.player_id as number);
  // Active players, plus retired ones already in this session
  const players = all.filter((p) => p.active || chosen.includes(p.id));

  return (
    <Shell section="nets" active="/nets" qs={`?team=${team.id}`}>
      <div className="flex items-center gap-3">
        <Link href={`/nets?team=${team.id}`} className="flex h-11 w-11 items-center justify-center rounded-xl border border-club/15 bg-white/70 text-club" aria-label="Back to sessions">
          <Back />
        </Link>
        <div>
          <div className="text-[13px] font-semibold text-club-muted">{team.name}</div>
          <h2 className="text-[22px] font-bold">{existing ? "Edit session" : "New session"}</h2>
        </div>
      </div>
      <SessionForm
        teamId={team.id}
        players={players}
        initial={
          existing
            ? { ...existing, players: chosen }
            : { session_date: today(), venue: "", fee: 0, notes: "", start_time: "", end_time: "", players: [] }
        }
      />
      {existing && (
        <p className="px-1 text-[13px] text-club-muted">Removing a player here also removes their attendance and payment for this session.</p>
      )}
    </Shell>
  );
}
