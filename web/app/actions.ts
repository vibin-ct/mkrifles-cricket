"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  assertArea,
  checkPw,
  clearFails,
  getSess,
  getSettings,
  hashPw,
  recordFail,
  recoveryOk,
  setSetting,
  throttle,
  writeSess,
} from "@/lib/auth";
import { q, tx } from "@/lib/db";
import { today } from "@/lib/rules";
import type { Area } from "@/lib/session";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const safeNext = (n: string) => (n.startsWith("/") && !n.startsWith("//") ? n : "/");
const withMsg = (path: string, key: "msg" | "err", text: string) =>
  `${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(text)}`;
const unique = (e: unknown) => /unique|duplicate/i.test(String((e as Error)?.message ?? e));
const done = () => revalidatePath("/", "layout");

// ---------------- unlock / lock ----------------
export async function unlock(f: FormData) {
  const area = s(f, "area") as Area;
  const next = safeNext(s(f, "next") || "/");
  const pw = String(f.get("password") ?? "");
  const back = `/unlock?area=${area}&next=${encodeURIComponent(next)}`;
  if (!["app", "nets", "admin"].includes(area)) redirect("/");
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const key = `${area}:${ip}`;
  const wait = throttle(key);
  if (wait) redirect(withMsg(back, "err", wait));
  const cfg = await getSettings();
  const ok = checkPw(pw, cfg[`${area}_pw`]) || (area === "admin" && recoveryOk(pw));
  if (!ok) {
    recordFail(key);
    redirect(withMsg(back, "err", "Wrong password."));
  }
  clearFails(key);
  const sess = await getSess();
  sess[area] = Date.now();
  await writeSess(sess);
  redirect(next);
}

// ---------------- Nets ----------------
export type SessionInput = {
  id?: number;
  team_id: number;
  session_date: string;
  venue: string;
  fee: number;
  notes: string;
  players: number[];
};

export async function saveSession(i: SessionInput): Promise<{ ok: boolean; id?: number; error?: string }> {
  await assertArea("nets");
  if (!isDate(i.session_date)) return { ok: false, error: "Pick a date." };
  if (!i.players.length) return { ok: false, error: "Select at least one player." };
  const fee = Math.max(0, Number(i.fee) || 0);
  try {
    const id = await tx(async (t) => {
      let sid = i.id;
      if (sid) {
        await t("update sessions set session_date = $1::date, venue = $2, fee = $3, notes = $4 where id = $5",
          [i.session_date, i.venue.trim(), fee, i.notes.trim(), sid]);
      } else {
        const r = await t(
          "insert into sessions (team_id, session_date, venue, fee, notes) values ($1, $2::date, $3, $4, $5) returning id",
          [i.team_id, i.session_date, i.venue.trim(), fee, i.notes.trim()],
        );
        sid = r[0].id as number;
      }
      const have = new Set((await t("select player_id from session_players where session_id = $1", [sid])).map((r) => r.player_id as number));
      const want = new Set(i.players.map(Number));
      const add = [...want].filter((p) => !have.has(p));
      const drop = [...have].filter((p) => !want.has(p));
      if (add.length)
        await t(
          `insert into session_players (session_id, player_id, attended, paid, amount_paid)
           select $1, unnest($2::int[]), false, false, 0`,
          [sid, add],
        );
      if (drop.length) await t("delete from session_players where session_id = $1 and player_id = any($2::int[])", [sid, drop]);
      return sid!;
    });
    done();
    return { ok: true, id };
  } catch (e) {
    if (unique(e)) return { ok: false, error: "A session for this team, date and venue already exists." };
    throw e;
  }
}

export async function deleteSession(f: FormData) {
  await assertArea("nets");
  const id = Number(s(f, "id"));
  await tx(async (t) => {
    await t("delete from session_players where session_id = $1", [id]);
    await t("delete from sessions where id = $1", [id]);
  });
  done();
  redirect(withMsg(`/nets?team=${s(f, "team")}`, "msg", "Session deleted"));
}

/**
 * Add club players who turned up but weren't picked when the session was created (from any team).
 * They come in ticked as "came" and not yet paid.
 */
export async function addSessionPlayers(
  sid: number,
  ids: number[],
): Promise<{ ok: boolean; rows?: { id: number; player_id: number; name: string; attended: boolean; paid: boolean; amount: number; paid_date: string | null }[]; error?: string }> {
  await assertArea("nets");
  const want = [...new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (!want.length) return { ok: false, error: "Pick at least one player." };
  const added = await tx(async (t) => {
    if (!(await t("select 1 from sessions where id = $1", [sid])).length) return null;
    return t(
      `insert into session_players (session_id, player_id, attended, paid, amount_paid)
       select $1, p.id, true, false, 0 from players p
       where p.id = any($2::int[])
         and not exists (select 1 from session_players x where x.session_id = $1 and x.player_id = p.id)
       returning id, player_id`,
      [sid, want],
    );
  });
  if (!added) return { ok: false, error: "This session no longer exists." };
  if (!added.length) return { ok: false, error: "Already in this session." };
  const names = new Map(
    (await q("select id, name from players where id = any($1::int[])", [added.map((r) => r.player_id)])).map((r) => [r.id as number, r.name as string]),
  );
  return {
    ok: true,
    rows: added
      .map((r) => ({ id: r.id as number, player_id: r.player_id as number, name: names.get(r.player_id as number) ?? "", attended: true, paid: false, amount: 0, paid_date: null }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export type AttRow = { id: number; attended: boolean; paid: boolean; amount: number | null; paid_date: string | null };

/** Save attendance. Paid with no amount = the session fee. Only changed rows are written, in one statement. */
export async function saveAttendance(sid: number, rows: AttRow[]): Promise<{ ok: boolean; changed: number }> {
  await assertArea("nets");
  const [feeRow, curRows] = await Promise.all([
    q("select coalesce(fee, 0)::float8 as fee from sessions where id = $1", [sid]),
    q(
      `select id, coalesce(attended, false) as attended, coalesce(paid, false) as paid,
              coalesce(amount_paid, 0)::float8 as amount_paid, paid_date::text as paid_date
       from session_players where session_id = $1`,
      [sid],
    ),
  ]);
  const fee = Number(feeRow[0]?.fee ?? 0);
  const cur = new Map(curRows.map((r) => [r.id as number, r]));
  const now = today();
  const upd: { id: number; att: boolean; paid: boolean; amt: number; pdt: string | null }[] = [];
  for (const r of rows) {
    const o = cur.get(r.id);
    if (!o) continue; // not in this session
    let amt = r.amount == null || Number.isNaN(r.amount) ? 0 : Math.max(0, Number(r.amount));
    const paid = Boolean(r.paid);
    if (paid && amt === 0) amt = fee;
    let pdt = r.paid_date && isDate(r.paid_date) ? r.paid_date : null;
    if (!pdt && (paid || amt > 0)) pdt = o.paid_date ?? now;
    if (!paid && amt === 0) pdt = null;
    const same = o.attended === Boolean(r.attended) && o.paid === paid && Number(o.amount_paid) === amt && (o.paid_date ?? null) === pdt;
    if (!same) upd.push({ id: r.id, att: Boolean(r.attended), paid, amt, pdt });
  }
  if (upd.length) {
    await q(
      `update session_players sp set attended = v.att, paid = v.paid, amount_paid = v.amt, paid_date = v.pdt
       from (select unnest($1::int[]) as id, unnest($2::bool[]) as att, unnest($3::bool[]) as paid,
                    unnest($4::float8[]) as amt, unnest($5::date[]) as pdt) v
       where sp.id = v.id and sp.session_id = $6`,
      [upd.map((u) => u.id), upd.map((u) => u.att), upd.map((u) => u.paid), upd.map((u) => u.amt), upd.map((u) => u.pdt), sid],
    );
    done();
  }
  return { ok: true, changed: upd.length };
}

// ---------------- Team ----------------
export async function createMatch(f: FormData) {
  await assertArea("app");
  const tour = Number(s(f, "tournament_id"));
  const team = Number(s(f, "team_id"));
  const date = s(f, "match_date");
  const opp = s(f, "opponent");
  const back = `/team?t=${tour}&team=${team}`;
  if (!opp) redirect(withMsg(back, "err", "Enter the opponent's name."));
  if (!isDate(date)) redirect(withMsg(back, "err", "Pick a date."));
  let id = 0;
  try {
    const r = await q(
      `insert into matches (tournament_id, team_id, match_date, opponent, venue, home_away, notes)
       values ($1, $2, $3::date, $4, $5, $6, '') returning id`,
      [tour, team, date, opp, s(f, "venue"), s(f, "home_away") === "Away" ? "Away" : "Home"],
    );
    id = r[0].id;
  } catch (e) {
    if (unique(e)) redirect(withMsg(back, "err", "That match day already exists."));
    throw e;
  }
  done();
  redirect(withMsg(`/team/xi?t=${tour}&team=${team}&m=${id}`, "msg", "Match day created. Now pick the XI."));
}

export async function updateMatch(f: FormData) {
  await assertArea("app");
  const id = Number(s(f, "id"));
  const tour = Number(s(f, "t"));
  const team = Number(s(f, "team"));
  const date = s(f, "match_date");
  const opp = s(f, "opponent");
  // Return to the screen the edit came from (the match's Pick XI), only ever a Team page.
  const b = s(f, "back");
  const back = b.startsWith("/team") && !b.startsWith("//") ? b : `/team?t=${tour}&team=${team}`;
  if (!opp) redirect(withMsg(back, "err", "Enter the opponent's name."));
  if (!isDate(date)) redirect(withMsg(back, "err", "Pick a date."));
  try {
    await q(
      "update matches set match_date = $1::date, opponent = $2, venue = $3, home_away = $4 where id = $5 and tournament_id = $6 and team_id = $7",
      [date, opp, s(f, "venue"), s(f, "home_away") === "Away" ? "Away" : "Home", id, tour, team],
    );
  } catch (e) {
    if (unique(e)) redirect(withMsg(back, "err", "A match day against that opponent on that date already exists."));
    throw e;
  }
  done();
  redirect(withMsg(back, "msg", `Match day vs ${opp} updated`));
}

export async function deleteMatch(f: FormData) {
  await assertArea("app");
  const id = Number(s(f, "id"));
  await tx(async (t) => {
    await t("delete from match_players where match_id = $1", [id]);
    await t("delete from matches where id = $1", [id]);
  });
  done();
  redirect(withMsg(`/team?t=${s(f, "t")}&team=${s(f, "team")}`, "msg", "Match day deleted"));
}

export async function saveXI(mid: number, players: number[]): Promise<{ ok: boolean }> {
  await assertArea("app");
  await tx(async (t) => {
    const have = new Set((await t("select player_id from match_players where match_id = $1", [mid])).map((r) => r.player_id as number));
    const want = new Set(players.map(Number));
    const add = [...want].filter((p) => !have.has(p));
    const drop = [...have].filter((p) => !want.has(p));
    if (add.length) await t("insert into match_players (match_id, player_id) select $1, unnest($2::int[])", [mid, add]);
    if (drop.length) await t("delete from match_players where match_id = $1 and player_id = any($2::int[])", [mid, drop]);
  });
  done();
  return { ok: true };
}

// ---------------- Admin ----------------
const ADMIN = (tab: string, _extra = "") => `/admin?tab=${tab}`; // tab = the section to scroll back to

export async function addTeam(f: FormData) {
  await assertArea("admin");
  const n = s(f, "name");
  if (!n) redirect(withMsg(ADMIN("teams"), "err", "Enter a team name."));
  try {
    await q("insert into teams (name) values ($1)", [n]);
  } catch (e) {
    if (unique(e)) redirect(withMsg(ADMIN("teams"), "err", "That team already exists."));
    throw e;
  }
  done();
  redirect(withMsg(ADMIN("teams"), "msg", "Team added"));
}

export async function renameTeam(f: FormData) {
  await assertArea("admin");
  const n = s(f, "name");
  if (!n) redirect(withMsg(ADMIN("teams"), "err", "Enter a team name."));
  try {
    await q("update teams set name = $1 where id = $2", [n, Number(s(f, "id"))]);
  } catch (e) {
    if (unique(e)) redirect(withMsg(ADMIN("teams"), "err", "That name is taken."));
    throw e;
  }
  done();
  redirect(withMsg(ADMIN("teams"), "msg", "Team renamed"));
}

/* Teams are locked against deletion by default. An admin unlocks one first; the ids of unlocked
   teams are kept in the "teams_unlocked" setting, so new teams start locked too. */
const unlockedTeams = (cfg: Record<string, string>) => new Set((cfg.teams_unlocked ?? "").split(",").filter(Boolean).map(Number));

export async function setTeamLock(f: FormData) {
  await assertArea("admin");
  const id = Number(s(f, "id"));
  const lock = s(f, "lock") === "1";
  const ids = unlockedTeams(await getSettings());
  if (lock) ids.delete(id);
  else ids.add(id);
  await setSetting("teams_unlocked", [...ids].join(","));
  done();
  redirect(withMsg(ADMIN("teams"), "msg", lock ? "Team locked" : "Team unlocked. It can now be removed."));
}

export async function deleteTeam(f: FormData) {
  await assertArea("admin");
  const id = Number(s(f, "id"));
  const unlocked = unlockedTeams(await getSettings());
  if (!unlocked.has(id)) redirect(withMsg(ADMIN("teams"), "err", "This team is locked. Unlock it first to remove it."));
  const used = await q(
    `select (select count(*) from players where team_id = $1)::int + (select count(*) from sessions where team_id = $1)::int
            + (select count(*) from matches where team_id = $1)::int as n`,
    [id],
  );
  if (used[0].n > 0) redirect(withMsg(ADMIN("teams"), "err", "This team has players, sessions or match days, so it can't be removed. Move or remove its players first."));
  await q("delete from teams where id = $1", [id]);
  unlocked.delete(id);
  await setSetting("teams_unlocked", [...unlocked].join(","));
  done();
  redirect(withMsg(ADMIN("teams"), "msg", "Team removed"));
}

export async function renameClub(f: FormData) {
  await assertArea("admin");
  const n = s(f, "name");
  if (!n) redirect(withMsg(ADMIN("teams"), "err", "Enter the club name."));
  await setSetting("club_name", n.slice(0, 100));
  done();
  redirect(withMsg(ADMIN("teams"), "msg", "Club name saved"));
}

/** Remove the club-name row from Admin › Teams. Only hides the name; no team, player or history is touched. */
export async function removeClubRow() {
  await assertArea("admin");
  await setSetting("club_row", "off");
  done();
  redirect(withMsg(ADMIN("teams"), "msg", "Club name removed"));
}

const role = (v: string) => (["bat", "ball", "both"].includes(v) ? v : "");

export async function addPlayer(f: FormData) {
  await assertArea("admin");
  const team = Number(s(f, "team_id"));
  const back = ADMIN("players", `&team=${team}`);
  const n = s(f, "name");
  if (!n) redirect(withMsg(back, "err", "Enter the player's name."));
  try {
    await q("insert into players (team_id, name, contact, active, role) values ($1, $2, $3, true, $4)", [team, n, s(f, "contact"), role(s(f, "role"))]);
  } catch (e) {
    if (unique(e)) redirect(withMsg(back, "err", "A player with that name is already in this team."));
    throw e;
  }
  done();
  redirect(withMsg(back, "msg", `Added ${n}`));
}

export async function updatePlayer(f: FormData) {
  await assertArea("admin");
  const team = s(f, "team_id");
  const back = ADMIN("players", `&team=${team}`);
  const n = s(f, "name");
  if (!n) redirect(withMsg(back, "err", "Name can't be empty."));
  try {
    await q("update players set name = $1, contact = $2, role = $3, active = $4, team_id = $5 where id = $6", [
      n,
      s(f, "contact"),
      role(s(f, "role")),
      f.get("active") === "on",
      Number(team),
      Number(s(f, "id")),
    ]);
  } catch (e) {
    if (unique(e)) redirect(withMsg(back, "err", "A player with that name is already in this team."));
    throw e;
  }
  done();
  redirect(withMsg(back, "msg", `Saved ${n}`));
}

/** Delete a player with no history; players with sessions or matches are retired so records are kept. */
export async function removePlayer(f: FormData) {
  await assertArea("admin");
  const id = Number(s(f, "id"));
  const back = ADMIN("players", `&team=${s(f, "team_id")}`);
  const used = await q(
    "select (select count(*) from session_players where player_id = $1)::int + (select count(*) from match_players where player_id = $1)::int as n",
    [id],
  );
  if (used[0].n > 0) {
    await q("update players set active = false where id = $1", [id]);
    done();
    redirect(withMsg(back, "msg", "Player has history, so they were retired instead of deleted"));
  }
  await q("delete from players where id = $1", [id]);
  done();
  redirect(withMsg(back, "msg", "Player deleted"));
}

export async function addTournament(f: FormData) {
  await assertArea("admin");
  const n = s(f, "name");
  if (!n) redirect(withMsg(ADMIN("tournaments"), "err", "Enter a tournament name."));
  try {
    await q("insert into tournaments (name, season, active) values ($1, $2, true)", [n, s(f, "season")]);
  } catch (e) {
    if (unique(e)) redirect(withMsg(ADMIN("tournaments"), "err", "That tournament already exists."));
    throw e;
  }
  done();
  redirect(withMsg(ADMIN("tournaments"), "msg", "Tournament added"));
}

export async function updateTournament(f: FormData) {
  await assertArea("admin");
  const n = s(f, "name");
  if (!n) redirect(withMsg(ADMIN("tournaments"), "err", "Name can't be empty."));
  try {
    await q("update tournaments set name = $1, season = $2, active = $3 where id = $4", [n, s(f, "season"), f.get("active") === "on", Number(s(f, "id"))]);
  } catch (e) {
    if (unique(e)) redirect(withMsg(ADMIN("tournaments"), "err", "Two tournaments can't have the same name."));
    throw e;
  }
  done();
  redirect(withMsg(ADMIN("tournaments"), "msg", "Tournament saved"));
}

export async function removeTournament(f: FormData) {
  await assertArea("admin");
  const id = Number(s(f, "id"));
  const used = await q("select count(*)::int as n from matches where tournament_id = $1", [id]);
  if (used[0].n > 0) {
    await q("update tournaments set active = false where id = $1", [id]);
    done();
    redirect(withMsg(ADMIN("tournaments"), "msg", "It has match days, so it was made inactive instead"));
  }
  await q("delete from tournaments where id = $1", [id]);
  done();
  redirect(withMsg(ADMIN("tournaments"), "msg", "Tournament deleted"));
}

export async function setLock(f: FormData) {
  await assertArea("admin");
  const area = s(f, "area");
  if (area !== "nets" && area !== "app") redirect(ADMIN("access"));
  const on = s(f, "on") === "1";
  const cfg = await getSettings();
  if (on && !cfg[`${area}_pw`]) redirect(withMsg(ADMIN("access"), "err", "Set a password first."));
  await setSetting(`${area}_lock`, on ? "1" : "0");
  if (on) {
    const sess = await getSess();
    sess[area as Area] = Date.now(); // don't lock out the admin who just turned it on
    await writeSess(sess);
  }
  done();
  redirect(withMsg(ADMIN("access"), "msg", `${area === "nets" ? "Nets password" : "App password"} turned ${on ? "on" : "off"}`));
}

export async function changePassword(f: FormData) {
  await assertArea("admin");
  const area = s(f, "area");
  if (!["nets", "admin", "app"].includes(area)) redirect(ADMIN("access"));
  const pw = String(f.get("new") ?? "");
  const again = String(f.get("again") ?? "");
  if (area === "admin") {
    const cur = String(f.get("current") ?? "");
    const cfg = await getSettings();
    if (!(checkPw(cur, cfg.admin_pw) || recoveryOk(cur))) redirect(withMsg(ADMIN("access"), "err", "The current admin password is wrong."));
  }
  if (pw.length < 6) redirect(withMsg(ADMIN("access"), "err", "Use at least 6 characters."));
  if (pw !== again) redirect(withMsg(ADMIN("access"), "err", "The two new passwords don't match."));
  await setSetting(`${area}_pw`, hashPw(pw));
  done();
  redirect(withMsg(ADMIN("access"), "msg", "Password changed"));
}
