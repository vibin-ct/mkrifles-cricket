"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  assertArea,
  attemptKey,
  checkPw,
  clearFails,
  getSess,
  getSettings,
  grant,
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
import { amount, clean, idList, isDate, MAX, MAX_AMOUNT, MAX_FEE, posInt, safeNext } from "@/lib/validate";

// Every value below comes from the browser, so each is checked here: ids must be whole numbers,
// text has a length cap, money a range. All SQL uses $1-style parameters, never pasted-in values.
const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const id = (f: FormData, k: string) => posInt(s(f, k)) ?? 0;
const txt = (f: FormData, k: string, max: number) => clean(f.get(k), max);
const withMsg = (path: string, key: "msg" | "err", text: string) =>
  `${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(text)}`;
const unique = (e: unknown) => /unique|duplicate/i.test(String((e as Error)?.message ?? e));
const done = () => revalidatePath("/", "layout");

// ---------------- unlock / lock ----------------
export async function unlock(f: FormData) {
  const area = s(f, "area") as Area;
  if (!["app", "nets", "admin"].includes(area)) redirect("/");
  const next = safeNext(s(f, "next") || "/");
  const pw = String(f.get("password") ?? "");
  const back = `/unlock?area=${area}&next=${encodeURIComponent(next)}`;
  // Vercel puts the real visitor address in x-real-ip / first x-forwarded-for entry.
  const h = await headers();
  const ip = (h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",")[0] || "local").trim().slice(0, 64);
  const key = attemptKey(area, ip);
  const wait = await throttle(key);
  if (wait) redirect(withMsg(back, "err", wait));
  const cfg = await getSettings();
  const ok = pw.length <= MAX.password && (checkPw(pw, cfg[`${area}_pw`]) || (area === "admin" && recoveryOk(pw)));
  if (!ok) {
    await recordFail(key);
    redirect(withMsg(back, "err", "Wrong password."));
  }
  await clearFails(key);
  const sess = await getSess();
  await grant(sess, area, cfg);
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
  if (!i || typeof i !== "object") return { ok: false, error: "Something went wrong. Reload and try again." };
  const team = posInt(i.team_id);
  const editId = i.id == null ? null : posInt(i.id);
  if (!team || (i.id != null && !editId)) return { ok: false, error: "Something went wrong. Reload and try again." };
  if (!isDate(i.session_date)) return { ok: false, error: "Pick a date." };
  const players = idList(i.players);
  if (!players.length) return { ok: false, error: "Select at least one player." };
  const fee = amount(i.fee ?? 0, MAX_FEE);
  if (fee == null) return { ok: false, error: `The fee must be between £0 and £${MAX_FEE}.` };
  const venue = clean(i.venue, MAX.venue);
  const notes = clean(i.notes, MAX.notes);
  if (venue == null) return { ok: false, error: `Keep the venue under ${MAX.venue} characters.` };
  if (notes == null) return { ok: false, error: `Keep the notes under ${MAX.notes} characters.` };
  try {
    const id = await tx(async (t) => {
      let sid = editId;
      if (sid) {
        const r = await t("update sessions set session_date = $1::date, venue = $2, fee = $3, notes = $4 where id = $5 returning id",
          [i.session_date, venue, fee, notes, sid]);
        if (!r.length) return null;
      } else {
        const r = await t(
          "insert into sessions (team_id, session_date, venue, fee, notes) select $1, $2::date, $3, $4, $5 where exists (select 1 from teams where id = $1) returning id",
          [team, i.session_date, venue, fee, notes],
        );
        if (!r.length) return null;
        sid = r[0].id as number;
      }
      const have = new Set((await t("select player_id from session_players where session_id = $1", [sid])).map((r) => r.player_id as number));
      // Only real players: unknown ids are ignored instead of failing the whole save.
      const real = new Set((await t("select id from players where id = any($1::int[])", [players])).map((r) => r.id as number));
      const want = new Set(players.filter((p) => real.has(p)));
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
    if (!id) return { ok: false, error: "That session or team no longer exists." };
    done();
    return { ok: true, id };
  } catch (e) {
    if (unique(e)) return { ok: false, error: "A session for this team, date and venue already exists." };
    throw e;
  }
}

export async function deleteSession(f: FormData) {
  await assertArea("nets");
  const sid = id(f, "id");
  await tx(async (t) => {
    await t("delete from session_players where session_id = $1", [sid]);
    await t("delete from sessions where id = $1", [sid]);
  });
  done();
  redirect(withMsg(`/nets?team=${id(f, "team")}`, "msg", "Session deleted"));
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
  const want = idList(ids);
  if (!posInt(sid)) return { ok: false, error: "This session no longer exists." };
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
  if (!posInt(sid) || !Array.isArray(rows) || rows.length > 500) return { ok: false, changed: 0 };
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
    if (!r || typeof r !== "object") continue;
    const o = cur.get(r.id);
    if (!o) continue; // not in this session
    // Blank, negative, not-a-number or over £10,000 counts as nothing paid.
    let amt = r.amount == null ? 0 : (amount(r.amount, MAX_AMOUNT) ?? 0);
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
  const tour = id(f, "tournament_id");
  const team = id(f, "team_id");
  const date = s(f, "match_date");
  const opp = txt(f, "opponent", MAX.opponent);
  const venue = txt(f, "venue", MAX.venue);
  const back = `/team?t=${tour}&team=${team}`;
  if (!opp) redirect(withMsg(back, "err", opp == null ? "Keep the opponent's name under 100 characters." : "Enter the opponent's name."));
  if (venue == null) redirect(withMsg(back, "err", "Keep the venue under 100 characters."));
  if (!isDate(date)) redirect(withMsg(back, "err", "Pick a date."));
  let mid = 0;
  try {
    const r = await q(
      `insert into matches (tournament_id, team_id, match_date, opponent, venue, home_away, notes)
       select $1, $2, $3::date, $4, $5, $6, ''
       where exists (select 1 from tournaments where id = $1) and exists (select 1 from teams where id = $2) returning id`,
      [tour, team, date, opp, venue, s(f, "home_away") === "Away" ? "Away" : "Home"],
    );
    if (!r.length) redirect(withMsg(back, "err", "That tournament or team no longer exists."));
    mid = r[0].id;
  } catch (e) {
    if (unique(e)) redirect(withMsg(back, "err", "That match day already exists."));
    throw e;
  }
  done();
  redirect(withMsg(`/team/xi?t=${tour}&team=${team}&m=${mid}`, "msg", "Match day created. Now pick the XI."));
}

export async function updateMatch(f: FormData) {
  await assertArea("app");
  const mid = id(f, "id");
  const tour = id(f, "t");
  const team = id(f, "team");
  const date = s(f, "match_date");
  const opp = txt(f, "opponent", MAX.opponent);
  const venue = txt(f, "venue", MAX.venue);
  // Return to the screen the edit came from (the match's Pick XI), only ever a Team page.
  const b = safeNext(s(f, "back"));
  const back = /^\/team([/?]|$)/.test(b) ? b : `/team?t=${tour}&team=${team}`;
  if (!opp) redirect(withMsg(back, "err", opp == null ? "Keep the opponent's name under 100 characters." : "Enter the opponent's name."));
  if (venue == null) redirect(withMsg(back, "err", "Keep the venue under 100 characters."));
  if (!isDate(date)) redirect(withMsg(back, "err", "Pick a date."));
  try {
    await q(
      "update matches set match_date = $1::date, opponent = $2, venue = $3, home_away = $4 where id = $5 and tournament_id = $6 and team_id = $7",
      [date, opp, venue, s(f, "home_away") === "Away" ? "Away" : "Home", mid, tour, team],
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
  const mid = id(f, "id");
  await tx(async (t) => {
    await t("delete from match_players where match_id = $1", [mid]);
    await t("delete from matches where id = $1", [mid]);
  });
  done();
  redirect(withMsg(`/team?t=${id(f, "t")}&team=${id(f, "team")}`, "msg", "Match day deleted"));
}

/** Most players a match day can have picked (the XI plus a few reserves); the screen itself stops at 11. */
const XI_MAX = 15;

export async function saveXI(mid: number, players: number[]): Promise<{ ok: boolean; error?: string }> {
  await assertArea("app");
  const ids = idList(players);
  if (!posInt(mid)) return { ok: false, error: "This match day no longer exists." };
  if (ids.length > XI_MAX) return { ok: false, error: `Pick at most ${XI_MAX} players.` };
  const ok = await tx(async (t) => {
    if (!(await t("select 1 from matches where id = $1", [mid])).length) return false;
    const real = new Set((await t("select id from players where id = any($1::int[])", [ids])).map((r) => r.id as number));
    const have = new Set((await t("select player_id from match_players where match_id = $1", [mid])).map((r) => r.player_id as number));
    const want = new Set(ids.filter((p) => real.has(p)));
    const add = [...want].filter((p) => !have.has(p));
    const drop = [...have].filter((p) => !want.has(p));
    if (add.length) await t("insert into match_players (match_id, player_id) select $1, unnest($2::int[])", [mid, add]);
    if (drop.length) await t("delete from match_players where match_id = $1 and player_id = any($2::int[])", [mid, drop]);
    return true;
  });
  if (!ok) return { ok: false, error: "This match day no longer exists." };
  done();
  return { ok: true };
}

// ---------------- Admin ----------------
const ADMIN = (tab: string, _extra = "") => `/admin?tab=${tab}`; // tab = the section to scroll back to

export async function addTeam(f: FormData) {
  await assertArea("admin");
  const n = txt(f, "name", MAX.name);
  if (!n) redirect(withMsg(ADMIN("teams"), "err", n == null ? "Keep the name under 100 characters." : "Enter a team name."));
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
  const n = txt(f, "name", MAX.name);
  if (!n) redirect(withMsg(ADMIN("teams"), "err", n == null ? "Keep the name under 100 characters." : "Enter a team name."));
  try {
    await q("update teams set name = $1 where id = $2", [n, id(f, "id")]);
  } catch (e) {
    if (unique(e)) redirect(withMsg(ADMIN("teams"), "err", "That name is taken."));
    throw e;
  }
  done();
  redirect(withMsg(ADMIN("teams"), "msg", "Team renamed"));
}

/* Teams are locked against deletion by default. An admin unlocks one first; the ids of unlocked
   teams are kept in the "teams_unlocked" setting, so new teams start locked too. */
const unlockedTeams = (cfg: Record<string, string>) =>
  new Set((cfg.teams_unlocked ?? "").split(",").map((v) => posInt(v)).filter((v): v is number => v != null));

export async function setTeamLock(f: FormData) {
  await assertArea("admin");
  const tid = id(f, "id");
  if (!tid) redirect(ADMIN("teams"));
  const lock = s(f, "lock") === "1";
  const ids = unlockedTeams(await getSettings());
  if (lock) ids.delete(tid);
  else ids.add(tid);
  await setSetting("teams_unlocked", [...ids].join(","));
  done();
  redirect(withMsg(ADMIN("teams"), "msg", lock ? "Team locked" : "Team unlocked. It can now be removed."));
}

export async function deleteTeam(f: FormData) {
  await assertArea("admin");
  const tid = id(f, "id");
  const unlocked = unlockedTeams(await getSettings());
  if (!unlocked.has(tid)) redirect(withMsg(ADMIN("teams"), "err", "This team is locked. Unlock it first to remove it."));
  const used = await q(
    `select (select count(*) from players where team_id = $1)::int + (select count(*) from sessions where team_id = $1)::int
            + (select count(*) from matches where team_id = $1)::int as n`,
    [tid],
  );
  if (used[0].n > 0) redirect(withMsg(ADMIN("teams"), "err", "This team has players, sessions or match days, so it can't be removed. Move or remove its players first."));
  await q("delete from teams where id = $1", [tid]);
  unlocked.delete(tid);
  await setSetting("teams_unlocked", [...unlocked].join(","));
  done();
  redirect(withMsg(ADMIN("teams"), "msg", "Team removed"));
}

export async function renameClub(f: FormData) {
  await assertArea("admin");
  const n = txt(f, "name", MAX.name);
  if (!n) redirect(withMsg(ADMIN("teams"), "err", n == null ? "Keep the name under 100 characters." : "Enter the club name."));
  await setSetting("club_name", n);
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
  const team = id(f, "team_id");
  const back = ADMIN("players", `&team=${team}`);
  const n = txt(f, "name", MAX.name);
  const contact = txt(f, "contact", MAX.contact);
  if (!n) redirect(withMsg(back, "err", n == null ? "Keep the name under 100 characters." : "Enter the player's name."));
  if (contact == null) redirect(withMsg(back, "err", "Keep the contact under 100 characters."));
  try {
    const r = await q(
      "insert into players (team_id, name, contact, active, role) select $1, $2, $3, true, $4 where exists (select 1 from teams where id = $1) returning id",
      [team, n, contact, role(s(f, "role"))],
    );
    if (!r.length) redirect(withMsg(back, "err", "That team no longer exists."));
  } catch (e) {
    if (unique(e)) redirect(withMsg(back, "err", "A player with that name is already in this team."));
    throw e;
  }
  done();
  redirect(withMsg(back, "msg", `Added ${n}`));
}

export async function updatePlayer(f: FormData) {
  await assertArea("admin");
  const team = id(f, "team_id");
  const back = ADMIN("players", `&team=${team}`);
  const n = txt(f, "name", MAX.name);
  const contact = txt(f, "contact", MAX.contact);
  if (!n) redirect(withMsg(back, "err", n == null ? "Keep the name under 100 characters." : "Name can't be empty."));
  if (contact == null) redirect(withMsg(back, "err", "Keep the contact under 100 characters."));
  try {
    await q(
      "update players set name = $1, contact = $2, role = $3, active = $4, team_id = $5 where id = $6 and exists (select 1 from teams where id = $5)",
      [n, contact, role(s(f, "role")), f.get("active") === "on", team, id(f, "id")],
    );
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
  const pid = id(f, "id");
  const back = ADMIN("players", `&team=${id(f, "team_id")}`);
  const used = await q(
    "select (select count(*) from session_players where player_id = $1)::int + (select count(*) from match_players where player_id = $1)::int as n",
    [pid],
  );
  if (used[0].n > 0) {
    await q("update players set active = false where id = $1", [pid]);
    done();
    redirect(withMsg(back, "msg", "Player has history, so they were retired instead of deleted"));
  }
  await q("delete from players where id = $1", [pid]);
  done();
  redirect(withMsg(back, "msg", "Player deleted"));
}

export async function addTournament(f: FormData) {
  await assertArea("admin");
  const n = txt(f, "name", MAX.name);
  const season = txt(f, "season", MAX.season);
  if (!n) redirect(withMsg(ADMIN("tournaments"), "err", n == null ? "Keep the name under 100 characters." : "Enter a tournament name."));
  if (season == null) redirect(withMsg(ADMIN("tournaments"), "err", `Keep the season under ${MAX.season} characters.`));
  try {
    await q("insert into tournaments (name, season, active) values ($1, $2, true)", [n, season]);
  } catch (e) {
    if (unique(e)) redirect(withMsg(ADMIN("tournaments"), "err", "That tournament already exists."));
    throw e;
  }
  done();
  redirect(withMsg(ADMIN("tournaments"), "msg", "Tournament added"));
}

export async function updateTournament(f: FormData) {
  await assertArea("admin");
  const n = txt(f, "name", MAX.name);
  const season = txt(f, "season", MAX.season);
  if (!n) redirect(withMsg(ADMIN("tournaments"), "err", n == null ? "Keep the name under 100 characters." : "Name can't be empty."));
  if (season == null) redirect(withMsg(ADMIN("tournaments"), "err", `Keep the season under ${MAX.season} characters.`));
  try {
    await q("update tournaments set name = $1, season = $2, active = $3 where id = $4", [n, season, f.get("active") === "on", id(f, "id")]);
  } catch (e) {
    if (unique(e)) redirect(withMsg(ADMIN("tournaments"), "err", "Two tournaments can't have the same name."));
    throw e;
  }
  done();
  redirect(withMsg(ADMIN("tournaments"), "msg", "Tournament saved"));
}

export async function removeTournament(f: FormData) {
  await assertArea("admin");
  const tid = id(f, "id");
  const used = await q("select count(*)::int as n from matches where tournament_id = $1", [tid]);
  if (used[0].n > 0) {
    await q("update tournaments set active = false where id = $1", [tid]);
    done();
    redirect(withMsg(ADMIN("tournaments"), "msg", "It has match days, so it was made inactive instead"));
  }
  await q("delete from tournaments where id = $1", [tid]);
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
    await grant(sess, area as Area, cfg); // don't lock out the admin who just turned it on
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
  if (pw.length > MAX.password) redirect(withMsg(ADMIN("access"), "err", `Use at most ${MAX.password} characters.`));
  if (pw !== again) redirect(withMsg(ADMIN("access"), "err", "The two new passwords don't match."));
  const hashed = hashPw(pw);
  await setSetting(`${area}_pw`, hashed);
  // Everyone else signed in with the old password is signed out; this admin stays in.
  const sess = await getSess();
  await grant(sess, area as Area, { [`${area}_pw`]: hashed });
  if (area !== "admin" && sess.admin) await grant(sess, "admin");
  await writeSess(sess);
  done();
  redirect(withMsg(ADMIN("access"), "msg", "Password changed"));
}
