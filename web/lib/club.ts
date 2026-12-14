import "server-only";
import { q } from "./db";

/** The club's name, as set in Admin › Teams. */
export const clubName = (cfg: Record<string, string>) => cfg.club_name || "MK Rifles CC";

/** The club's own team, where every new member is a player by default. Created the first time it's needed. */
export async function clubTeamId(name: string): Promise<number> {
  const r = await q("insert into teams (name) values ($1) on conflict (name) do nothing returning id", [name]);
  return (r[0]?.id as number) ?? ((await q("select id from teams where name = $1", [name]))[0].id as number);
}
