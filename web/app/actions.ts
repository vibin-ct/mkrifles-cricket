"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  assertArea,
  attempt,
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
import { clubName, clubTeamId } from "@/lib/club";
import { ATTENDED } from "@/lib/me";
import { dayLabel, tidyClub, timeLabel, whenLabel } from "@/lib/format";
import { notifyAll, notifyPlayers } from "@/lib/push";
import { setTicket } from "@/lib/ticket";
import { pushEndpointOk } from "@/lib/webpush";
import { q, tx } from "@/lib/db";
import { today } from "@/lib/rules";
import type { Area } from "@/lib/session";
import { amount, clean, idList, isDate, isEmail, MAX, MAX_AMOUNT, MAX_FEE, posInt, safeNext } from "@/lib/validate";
import {
  accountsOn,
  audit,
  clearMemberCookie,
  getMember,
  hasAdminMember,
  limitKey,
  memberCan,
  newResetLink,
  normEmail,
  PW_MAX,
  PW_MIN,
  recentlyConfirmed,
  resetTarget,
  setMemberCookie,
  tokenHash,
  visitorIp,
} from "@/lib/members";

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
  if (accountsOn(await getSettings())) redirect(`/signin?next=${encodeURIComponent(next)}`); // shared passwords are off
  const pw = String(f.get("password") ?? "");
  const back = `/unlock?area=${area}&next=${encodeURIComponent(next)}`;
  // Vercel puts the real visitor address in x-real-ip / first x-forwarded-for entry.
  const h = await headers();
  const ip = (h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",")[0] || "local").trim().slice(0, 64);
  const key = attemptKey(area, ip);
  const wait = await throttle(key);
  if (wait) redirect(withMsg(back, "err", wait));
  const cfg = await getSettings();
  const ok = pw.length <= MAX.password && (await checkPw(pw, cfg[`${area}_pw`]) || (area === "admin" && recoveryOk(pw)));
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
  start_time?: string; // "19:00", or "" for none
  end_time?: string;
  players: number[];
  notify?: boolean; // new sessions: tell every player who turned notifications on
};

export async function saveSession(i: SessionInput): Promise<{ ok: boolean; id?: number; error?: string; notified?: number; moved?: boolean }> {
  await assertArea("nets");
  if (!i || typeof i !== "object") return { ok: false, error: "Something went wrong. Reload and try again." };
  const team = posInt(i.team_id);
  const editId = i.id == null ? null : posInt(i.id);
  if (!team || (i.id != null && !editId)) return { ok: false, error: "Something went wrong. Reload and try again." };
  if (!isDate(i.session_date)) return { ok: false, error: "Pick a date." };
  const players = idList(i.players);
  // Players are optional: their Available replies fill the list.
  const fee = amount(i.fee ?? 0, MAX_FEE);
  if (fee == null) return { ok: false, error: `The fee must be between £0 and £${MAX_FEE}.` };
  const venue = clean(i.venue, MAX.venue);
  const notes = clean(i.notes, MAX.notes);
  if (venue == null) return { ok: false, error: `Keep the venue under ${MAX.venue} characters.` };
  if (notes == null) return { ok: false, error: `Keep the notes under ${MAX.notes} characters.` };
  const hhmm = (v: unknown) => (v == null || v === "" ? "" : typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null);
  const from = hhmm(i.start_time);
  const to = hhmm(i.end_time);
  if (from == null || to == null) return { ok: false, error: "Pick the times again." };
  if (!from || !to) return { ok: false, error: "Add the From and To times." };
  if (to <= from) return { ok: false, error: "The To time must be after the From time." };
  let before: { d: string; s: string; e: string } | undefined;
  try {
    const id = await tx(async (t) => {
      let sid = editId;
      if (sid) {
        before = (
          await t("select session_date::text as d, coalesce(to_char(start_time, 'HH24:MI'), '') as s, coalesce(to_char(end_time, 'HH24:MI'), '') as e from sessions where id = $1", [sid])
        )[0] as typeof before;
        const r = await t("update sessions set session_date = $1::date, venue = $2, fee = $3, notes = $4, start_time = $6::time, end_time = $7::time where id = $5 returning id",
          [i.session_date, venue, fee, notes, sid, from || null, to || null]);
        if (!r.length) return null;
      } else {
        const r = await t(
          "insert into sessions (team_id, session_date, venue, fee, notes, start_time, end_time) select $1, $2::date, $3, $4, $5, $6::time, $7::time where exists (select 1 from teams where id = $1) returning id",
          [team, i.session_date, venue, fee, notes, from || null, to || null],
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
    let notified = 0;
    if (!editId && i.notify === true) {
      const team = (await q("select name from teams where id = $1", [i.team_id]))[0]?.name ?? "";
      const when = new Date(`${i.session_date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
      const bits = [venue || "Nets", fee ? `£${fee.toFixed(2)}` : "", team].filter(Boolean);
      const hours = timeLabel(from, to);
      notified = (await notifyAll({ title: `New nets session: ${when}${hours ? `, ${hours}` : ""}`, body: bits.join(" · "), url: "/club" })).sent;
    }
    // A changed day or time of a session still to come: tell the players, who may have planned around the old one.
    const moved = before && (before.d !== i.session_date || before.s !== from || before.e !== to);
    if (editId && moved && i.session_date >= today()) {
      const was = before!.d === i.session_date ? timeLabel(before!.s, before!.e) || "no time set" : whenLabel(before!.d, before!.s, before!.e);
      notified = (
        await notifyAll({
          title: `Nets changed: now ${whenLabel(i.session_date, from, to)}`,
          body: `${venue || "Nets"} · was ${was}. Check you can still make it.`,
          url: "/club",
        })
      ).sent;
    }
    return { ok: true, id, notified, moved: Boolean(editId && moved) };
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
      `update session_players sp set attended = v.att, paid = v.paid, amount_paid = v.amt, paid_date = v.pdt,
              attended_by = case when coalesce(sp.attended, false) is distinct from v.att then 'manager' else sp.attended_by end,
              paid_by = case when (coalesce(sp.paid, false), coalesce(sp.amount_paid, 0)::float8) is distinct from (v.paid, v.amt) then 'manager' else sp.paid_by end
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
  await assertArea("team");
  const tour = id(f, "tournament_id");
  const team = id(f, "team_id");
  const date = s(f, "match_date");
  const opp = tidyClub(txt(f, "opponent", MAX.opponent));
  const venue = txt(f, "venue", MAX.venue);
  const back = `/team?t=${tour}&team=${team}`;
  const fee = amount(s(f, "fee") || 0, MAX_FEE);
  if (fee == null) redirect(withMsg(back, "err", `The match fee must be between £0 and £${MAX_FEE}.`));
  if (!opp) redirect(withMsg(back, "err", opp == null ? "Keep the opponent's name under 100 characters." : "Enter the opponent's name."));
  if (venue == null) redirect(withMsg(back, "err", "Keep the venue under 100 characters."));
  if (!isDate(date)) redirect(withMsg(back, "err", "Pick a date."));
  // The database only blocks an exact repeat; "Bedford cc" and "Bedford CC" are the same club.
  const same = await q(
    "select 1 from matches where tournament_id = $1 and team_id = $2 and match_date = $3::date and lower(opponent) = lower($4) limit 1",
    [tour, team, date, opp],
  );
  if (same.length) redirect(withMsg(back, "err", "That match day already exists."));
  let mid = 0;
  try {
    const r = await q(
      `insert into matches (tournament_id, team_id, match_date, opponent, venue, home_away, notes, fee)
       select $1, $2, $3::date, $4, $5, $6, '', $7
       where exists (select 1 from tournaments where id = $1) and exists (select 1 from teams where id = $2) returning id`,
      [tour, team, date, opp, venue, s(f, "home_away") === "Away" ? "Away" : "Home", fee],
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
  await assertArea("team");
  const mid = id(f, "id");
  const tour = id(f, "t");
  const team = id(f, "team");
  const date = s(f, "match_date");
  const opp = tidyClub(txt(f, "opponent", MAX.opponent));
  const venue = txt(f, "venue", MAX.venue);
  // Return to the screen the edit came from (the match's Pick XI), only ever a Team page.
  const b = safeNext(s(f, "back"));
  const back = /^\/team([/?]|$)/.test(b) ? b : `/team?t=${tour}&team=${team}`;
  const fee = amount(s(f, "fee") || 0, MAX_FEE);
  if (fee == null) redirect(withMsg(back, "err", `The match fee must be between £0 and £${MAX_FEE}.`));
  if (!opp) redirect(withMsg(back, "err", opp == null ? "Keep the opponent's name under 100 characters." : "Enter the opponent's name."));
  if (venue == null) redirect(withMsg(back, "err", "Keep the venue under 100 characters."));
  if (!isDate(date)) redirect(withMsg(back, "err", "Pick a date."));
  try {
    await q(
      "update matches set match_date = $1::date, opponent = $2, venue = $3, home_away = $4, fee = $8 where id = $5 and tournament_id = $6 and team_id = $7",
      [date, opp, venue, s(f, "home_away") === "Away" ? "Away" : "Home", mid, tour, team, fee],
    );
  } catch (e) {
    if (unique(e)) redirect(withMsg(back, "err", "A match day against that opponent on that date already exists."));
    throw e;
  }
  done();
  redirect(withMsg(back, "msg", `Match day vs ${opp} updated`));
}

export async function deleteMatch(f: FormData) {
  await assertArea("team");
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

export async function saveXI(mid: number, players: number[]): Promise<{ ok: boolean; error?: string; notified?: number }> {
  await assertArea("team");
  const ids = idList(players);
  if (!posInt(mid)) return { ok: false, error: "This match day no longer exists." };
  if (ids.length > XI_MAX) return { ok: false, error: `Pick at most ${XI_MAX} players.` };
  let added: number[] = [];
  const ok = await tx(async (t) => {
    if (!(await t("select 1 from matches where id = $1", [mid])).length) return false;
    const real = new Set((await t("select id from players where id = any($1::int[])", [ids])).map((r) => r.id as number));
    const have = new Set((await t("select player_id from match_players where match_id = $1", [mid])).map((r) => r.player_id as number));
    const want = new Set(ids.filter((p) => real.has(p)));
    const add = [...want].filter((p) => !have.has(p));
    const drop = [...have].filter((p) => !want.has(p));
    if (add.length) await t("insert into match_players (match_id, player_id) select $1, unnest($2::int[])", [mid, add]);
    if (drop.length) await t("delete from match_players where match_id = $1 and player_id = any($2::int[])", [mid, drop]);
    added = add;
    return true;
  });
  if (!ok) return { ok: false, error: "This match day no longer exists." };
  done();
  // Tell newly picked players, for matches today or later. Re-saving doesn't notify the same people again.
  let notified = 0;
  const m = (
    await q(
      `select m.match_date::text as match_date, m.opponent, coalesce(m.venue, '') as venue, m.home_away, t.name as team
       from matches m join teams t on t.id = m.team_id where m.id = $1 and m.match_date >= $2::date`,
      [mid, today()],
    )
  )[0] as { match_date: string; opponent: string; venue: string; home_away: string; team: string } | undefined;
  if (m && added.length) {
    try {
      notified = (
        await notifyPlayers(added, {
          title: `You're picked: ${m.team} vs ${tidyClub(m.opponent)}`,
          body: `${dayLabel(m.match_date)} · ${m.home_away}${m.venue ? ` · ${m.venue}` : ""}`,
          url: "/club/matches",
        })
      ).sent;
    } catch {
      // A failed notification never undoes the saved XI.
    }
  }
  return { ok: true, notified };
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
  const old = clubName(await getSettings());
  try {
    await q("update teams set name = $2 where name = $1", [old, n]);
  } catch (e) {
    if (unique(e)) redirect(withMsg(ADMIN("teams"), "err", "A team already has that name."));
    throw e;
  }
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
    if (!(await checkPw(cur, cfg.admin_pw) || recoveryOk(cur))) redirect(withMsg(ADMIN("access"), "err", "The current admin password is wrong."));
  }
  if (pw.length < 6) redirect(withMsg(ADMIN("access"), "err", "Use at least 6 characters."));
  if (pw.length > MAX.password) redirect(withMsg(ADMIN("access"), "err", `Use at most ${MAX.password} characters.`));
  if (pw !== again) redirect(withMsg(ADMIN("access"), "err", "The two new passwords don't match."));
  const hashed = await hashPw(pw);
  await setSetting(`${area}_pw`, hashed);
  // Everyone else signed in with the old password is signed out; this admin stays in.
  const sess = await getSess();
  await grant(sess, area as Area, { [`${area}_pw`]: hashed });
  if (area !== "admin" && sess.admin) await grant(sess, "admin");
  await writeSess(sess);
  done();
  redirect(withMsg(ADMIN("access"), "msg", "Password changed"));
}

// ---------------- Personal accounts ----------------
// Every check happens here on the server; the screens only show what each person may do.

const pwProblem = (pw: string, again?: string) =>
  pw.length < PW_MIN ? `Use at least ${PW_MIN} characters.` : pw.length > PW_MAX ? `Use at most ${PW_MAX} characters.` : again !== undefined && pw !== again ? "The two passwords don't match." : null;
// Comparing against a dummy hash when the email is unknown takes as long as a real check, so timing
// can't reveal which emails have accounts.
let dummyHash: string | undefined;
const dummy = async () => (dummyHash ??= await hashPw("not-a-real-password"));

export async function signIn(f: FormData) {
  const email = normEmail(f.get("email"));
  const pw = String(f.get("password") ?? "");
  const next = safeNext(s(f, "next") || "");
  const back = `/signin?${new URLSearchParams({ ...(next !== "/" ? { next } : {}), email }).toString()}`;
  const ipKey = limitKey("signin-ip", await visitorIp());
  const acctKey = limitKey("signin-acct", email);
  const wait = (await throttle(ipKey)) ?? (await attempt(acctKey));
  if (wait) redirect(withMsg(back, "err", wait));
  const r = email && pw.length <= PW_MAX ? await q("select id, pw_hash, session_version, status from members where email = $1", [email]) : [];
  const m = r[0];
  // An account still waiting for approval gets the same answer as an unknown one.
  const ok = (await checkPw(pw, m?.pw_hash ?? (await dummy()))) && m?.status === "approved";
  if (!ok) {
    await recordFail(ipKey);
    redirect(withMsg(back, "err", "Wrong email or password, or your request is still waiting for approval."));
  }
  await clearFails(acctKey);
  await setMemberCookie(m.id, m.session_version, true);
  redirect(next !== "/" ? next : "/");
}

const PENDING_MAX = 200;

export async function register(f: FormData) {
  // First name is needed, last name is up to them. Stored together as the member's name, as before.
  // (A form opened before this change still sends one "name" box.)
  const first = txt(f, f.has("first") ? "first" : "name", 50);
  const last = txt(f, "last", 50);
  const name = first == null || last == null ? null : [first, last].filter(Boolean).join(" ");
  const email = normEmail(f.get("email"));
  const phone = txt(f, "phone", 30);
  const pw = String(f.get("password") ?? "");
  const keep = new URLSearchParams({ first: first ?? "", last: last ?? "", email, phone: phone ?? "" }).toString();
  const back = `/register?${keep}`;
  if (name == null) redirect(withMsg(back, "err", "Keep each name under 50 characters."));
  if (!first) redirect(withMsg(back, "err", "Enter your first name."));
  if (!isEmail(email)) redirect(withMsg(back, "err", "Enter a valid email address, like name@gmail.com."));
  if (phone == null || (phone && !/^[+\d][\d ()-]{6,}$/.test(phone))) redirect(withMsg(back, "err", "Enter a valid phone number, or leave it empty."));
  const bad = pwProblem(pw);
  if (bad) redirect(withMsg(back, "err", bad));
  // At most a few requests per visitor in a short time, so nobody can flood the approvals list.
  const ipKey = limitKey("register-ip", await visitorIp());
  const wait = await attempt(ipKey);
  if (wait) redirect(withMsg(back, "err", wait));
  // And a ceiling overall, in case someone keeps changing address. A real club never has this many waiting.
  const waiting = await q("select count(*)::int as n from members where status = 'pending'");
  if (waiting[0].n >= PENDING_MAX) redirect(withMsg(back, "err", "Too many requests are waiting. Ask an admin to clear them first."));
  // Same screen, same kind of cookie and same amount of work whether or not the email has an account, so the form
  // can't be used to find out who is a member. If it's their own account and password, they're simply signed in.
  const find = async () => (await q("select id, pw_hash, session_version, status from members where email = $1", [email]))[0];
  let have = await find();
  if (!have) {
    const row = (
      await q("insert into members (email, name, phone, pw_hash) values ($1, $2, $3, $4) on conflict (email) do nothing returning id, session_version", [email, name, phone, await hashPw(pw)])
    )[0] as { id: number; session_version: number } | undefined;
    if (row) {
      await setTicket(row);
      redirect("/pending");
    }
    have = await find(); // two taps at once: the other one made it
  }
  const acctKey = limitKey("signin-acct", email);
  const locked = await attempt(acctKey);
  const mine = (await checkPw(pw, have?.pw_hash)) && !locked;
  if (mine) {
    await clearFails(acctKey);
    if (have.status === "approved") {
      await setMemberCookie(have.id, have.session_version, true);
      redirect("/");
    }
  }
  await setTicket(mine ? (have as { id: number; session_version: number }) : undefined);
  redirect("/pending");
}

export async function signOut() {
  await clearMemberCookie();
  redirect("/signin");
}

export async function changeMyPassword(f: FormData) {
  const m = await getMember();
  if (!m) redirect("/signin?next=/me");
  const cur = String(f.get("current") ?? "");
  const pw = String(f.get("new") ?? "");
  // An unlocked phone left lying around must not allow endless guesses at the password.
  const key = limitKey("confirm-acct", m.email);
  const wait = await attempt(key);
  if (wait) redirect(withMsg("/me", "err", wait));
  const r = await q("select pw_hash from members where id = $1", [m.id]);
  if (!(await checkPw(cur, r[0]?.pw_hash))) redirect(withMsg("/me", "err", "Your current password is wrong."));
  await clearFails(key);
  const bad = pwProblem(pw, String(f.get("again") ?? ""));
  if (bad) redirect(withMsg("/me", "err", bad));
  // A new password signs every other device out; this one stays signed in.
  const v = await q("update members set pw_hash = $1, session_version = session_version + 1 where id = $2 returning session_version", [await hashPw(pw), m.id]);
  await setMemberCookie(m.id, v[0].session_version, true);
  await audit(m.id, "password_changed", m.id);
  redirect(withMsg("/me", "msg", "Password changed. Other devices are signed out."));
}

/** Set a new password from a one-time reset link sent by an admin. */
export async function resetWithLink(f: FormData) {
  const token = s(f, "token");
  const back = `/reset/${encodeURIComponent(token)}`;
  const target = await resetTarget(token);
  if (!target) redirect(withMsg("/signin", "err", "This reset link has expired or was already used. Ask an admin for a new one."));
  const pw = String(f.get("new") ?? "");
  const bad = pwProblem(pw, String(f.get("again") ?? ""));
  if (bad) redirect(withMsg(back, "err", bad));
  const hash = await hashPw(pw); // before the transaction, so it isn't held open for it
  const v = await tx(async (t) => {
    const used = await t("update reset_tokens set used_at = now() where token_hash = $1 and used_at is null and expires_at > now() returning member_id", [tokenHash(token)]);
    if (!used.length) return null;
    return t("update members set pw_hash = $1, session_version = session_version + 1 where id = $2 returning id, session_version, status", [hash, target.id]);
  });
  if (!v?.length) redirect(withMsg("/signin", "err", "This reset link has expired or was already used. Ask an admin for a new one."));
  await setMemberCookie(v[0].id, v[0].session_version, true);
  await audit(target.id, "password_reset", target.id);
  redirect(withMsg(v[0].status === "approved" ? "/" : "/pending", "msg", "New password saved. You're signed in."));
}

/** Type your password again before sensitive admin actions. */
export async function confirmPassword(f: FormData) {
  const m = await getMember();
  if (!m) redirect("/signin");
  const next = safeNext(s(f, "next") || "/admin");
  const key = limitKey("confirm-acct", m.email);
  const wait = await attempt(key);
  if (wait) redirect(withMsg(`/confirm?next=${encodeURIComponent(next)}`, "err", wait));
  const r = await q("select pw_hash, session_version from members where id = $1", [m.id]);
  if (!(await checkPw(String(f.get("password") ?? ""), r[0]?.pw_hash))) {
    redirect(withMsg(`/confirm?next=${encodeURIComponent(next)}`, "err", "Wrong password."));
  }
  await clearFails(key);
  await setMemberCookie(m.id, r[0].session_version, true);
  redirect(next);
}

/** One-time set-up of the first admin account, using the existing admin password. Closed once an admin account exists. */
export async function setupFirstAdmin(f: FormData) {
  if (await hasAdminMember()) redirect(withMsg("/signin", "err", "Set-up is already done. Sign in instead."));
  const keep = new URLSearchParams({ name: s(f, "name"), email: normEmail(f.get("email")) }).toString();
  const back = `/setup?${keep}`;
  const ipKey = limitKey("setup-ip", await visitorIp());
  const wait = await throttle(ipKey);
  if (wait) redirect(withMsg(back, "err", wait));
  const key = String(f.get("admin_password") ?? "");
  const cfg = await getSettings();
  if (!(key.length <= MAX.password && (await checkPw(key, cfg.admin_pw) || recoveryOk(key)))) {
    await recordFail(ipKey);
    redirect(withMsg(back, "err", "The admin password is wrong."));
  }
  const name = txt(f, "name", MAX.name);
  const email = normEmail(f.get("email"));
  const pw = String(f.get("password") ?? "");
  if (!name) redirect(withMsg(back, "err", "Enter your full name."));
  if (!isEmail(email)) redirect(withMsg(back, "err", "Enter a valid email address, like name@gmail.com."));
  const bad = pwProblem(pw, String(f.get("again") ?? ""));
  if (bad) redirect(withMsg(back, "err", bad));
  await clearFails(ipKey);
  const r = await q(
    `insert into members (email, name, pw_hash, status, is_captain, is_nets, is_admin, decided_at)
     values ($1, $2, $3, 'approved', true, true, true, now())
     on conflict (email) do update set name = excluded.name, pw_hash = excluded.pw_hash, status = 'approved',
       is_captain = true, is_nets = true, is_admin = true, decided_at = now(), session_version = members.session_version + 1
     returning id, session_version`,
    [email, name, await hashPw(pw)],
  );
  await placePlayer(r[0].id, await clubTeamId(clubName(await getSettings())));
  await audit(r[0].id, "setup_first_admin", r[0].id);
  await setMemberCookie(r[0].id, r[0].session_version, true);
  done();
  redirect(withMsg("/admin?tab=approvals", "msg", "You're the first admin. Approve the committee next."));
}

/** Who is doing an admin action (null = someone using the old shared admin password). Sensitive changes need a recent password. */
/** The admin doing this, or null for the shared admin password. Sensitive changes need the admin's own password
 *  typed in the last 15 minutes: either in the form's own password box (one tap) or on the /confirm page. */
async function adminActor(needConfirm: boolean, back: string, f?: FormData): Promise<number | null> {
  await assertArea("admin");
  const m = await getMember();
  if (!memberCan(m, "admin")) return null;
  if (needConfirm && !(await recentlyConfirmed())) {
    const pw = String(f?.get("confirm_password") ?? "");
    if (!pw) redirect(`/confirm?next=${encodeURIComponent(back)}`);
    const key = limitKey("confirm-acct", m!.email);
    const wait = await attempt(key);
    if (wait) redirect(withMsg(back, "err", wait));
    const r = await q("select pw_hash, session_version from members where id = $1", [m!.id]);
    if (!(await checkPw(pw, r[0]?.pw_hash))) {
      redirect(withMsg(back, "err", "Wrong password. Nothing was changed."));
    }
    await clearFails(key);
    await setMemberCookie(m!.id, r[0].session_version, true);
  }
  return m!.id;
}
const roleFlags = (f: FormData) => ({ captain: f.get("captain") === "on", nets: f.get("nets") === "on", admin: f.get("admin") === "on" });
const flagText = (r: { captain: boolean; nets: boolean; admin: boolean }) => [r.captain && "captain", r.nets && "nets", r.admin && "admin"].filter(Boolean).join(",") || "player";

/** The team picked on an approval or member form: "club" (the default) or a team id. Null if it doesn't exist. */
async function chosenTeam(f: FormData): Promise<number | null> {
  const v = s(f, "team");
  if (!v || v === "club") return clubTeamId(clubName(await getSettings()));
  const t = posInt(v);
  if (!t) return null;
  return ((await q("select id from teams where id = $1", [t]))[0]?.id as number) ?? null;
}

/**
 * Every member is a player. Puts the member's player in a team: moves their existing player there, or creates
 * a new one (named as they registered; "Name 2" if that name is already taken in the team). Returns an error text.
 */
async function placePlayer(memberId: number, team: number): Promise<string | null> {
  const mem = (await q("select name, phone, player_id from members where id = $1", [memberId]))[0];
  if (!mem) return "That member no longer exists.";
  if (mem.player_id) {
    try {
      await q("update players set team_id = $2 where id = $1 and team_id <> $2", [mem.player_id, team]);
      return null;
    } catch (e) {
      if (unique(e)) return `There's already a player called ${mem.name} in that team.`;
      throw e;
    }
  }
  for (let n = 1; n <= 50; n++) {
    const name = n === 1 ? mem.name : `${String(mem.name).slice(0, 95)} ${n}`;
    const r = await q(
      `insert into players (team_id, name, contact, active, role) values ($1, $2, $3, true, '')
       on conflict (team_id, name) do nothing returning id`,
      [team, name, mem.phone ?? ""],
    );
    if (r.length) {
      await q("update members set player_id = $2 where id = $1", [memberId, r[0].id]);
      return null;
    }
  }
  return "Couldn't add the player. Try another team.";
}

/** Approve or reject a request. Approving can link the account to a player and switch on extra access. */
export async function decideMember(f: FormData) {
  const back = "/admin?tab=approvals";
  const id = posInt(s(f, "id")) ?? 0;
  const decision = s(f, "decision");
  // Only an explicit Approve or Reject counts: a form sent without saying which (e.g. the keyboard's Go key) does nothing.
  if (decision !== "approve" && decision !== "reject") redirect(withMsg(back, "err", "Tap Approve or Reject."));
  const approve = decision === "approve";
  const roles = roleFlags(f);
  const extra = approve && (roles.captain || roles.nets || roles.admin);
  const actor = await adminActor(extra, back, f);
  const team = approve ? await chosenTeam(f) : null;
  if (approve && !team) redirect(withMsg(back, "err", "That team no longer exists. Pick another."));
  const r = approve
    ? await q(
        `update members set status = 'approved', is_captain = $2, is_nets = $3, is_admin = $4, decided_at = now(), decided_by = $5
         where id = $1 and status = 'pending' returning name`,
        [id, roles.captain, roles.nets, roles.admin, actor],
      )
    : await q("update members set status = 'rejected', decided_at = now(), decided_by = $2 where id = $1 and status = 'pending' returning name", [id, actor]);
  if (!r.length) redirect(withMsg(back, "err", "That request was already dealt with."));
  const placed = approve ? await placePlayer(id, team!) : null;
  await audit(actor, approve ? "approve" : "reject", id, approve ? `${flagText(roles)},team=${team}` : "");
  done();
  if (placed) redirect(withMsg(back, "err", `Approved ${r[0].name}, but: ${placed}`));
  redirect(withMsg(back, "msg", approve ? `Approved ${r[0].name}` : `Rejected ${r[0].name}`));
}

/** Change a member's access or linked player. */
export async function updateMember(f: FormData) {
  const back = "/admin?tab=members";
  const actor = await adminActor(true, back, f);
  const id = posInt(s(f, "id")) ?? 0;
  const roles = roleFlags(f);
  if (actor === id && !roles.admin) redirect(withMsg(back, "err", "You can't remove your own admin access. Ask another admin."));
  const team = await chosenTeam(f);
  if (!team) redirect(withMsg(back, "err", "That team no longer exists. Pick another."));
  const r = await q(
    "update members set is_captain = $2, is_nets = $3, is_admin = $4 where id = $1 and status = 'approved' returning name",
    [id, roles.captain, roles.nets, roles.admin],
  );
  if (!r.length) redirect(withMsg(back, "err", "That member no longer exists."));
  const placed = await placePlayer(id, team);
  await audit(actor, "roles", id, `${flagText(roles)},team=${team}`);
  done();
  if (placed) redirect(withMsg(back, "err", placed));
  redirect(withMsg(back, "msg", `Saved ${r[0].name}`));
}

/** Remove a member: their account is deleted and they are signed out everywhere. Their player history stays. */
export async function removeMember(f: FormData) {
  const back = "/admin?tab=members";
  const actor = await adminActor(true, back);
  const id = posInt(s(f, "id")) ?? 0;
  if (actor === id) redirect(withMsg(back, "err", "You can't remove yourself. Ask another admin."));
  const r = await q("delete from members where id = $1 returning name, player_id", [id]);
  if (!r.length) redirect(withMsg(back, "err", "That member no longer exists."));
  await tidyPlayer(r[0].player_id, false);
  await audit(actor, "remove", id);
  done();
  redirect(withMsg(back, "msg", `Removed ${r[0].name}`));
}

/**
 * After an account is removed: a player with no nets or match history goes too. One with history stays, so the
 * club's records add up; when the person deleted their own account, the phone number is cleared from it.
 */
async function tidyPlayer(playerId: number | null, selfDelete: boolean) {
  if (!playerId) return;
  const used = await q(
    `select exists (select 1 from session_players where player_id = $1) or exists (select 1 from match_players where player_id = $1) as used`,
    [playerId],
  );
  if (!used[0]?.used) await q("delete from players where id = $1 and not exists (select 1 from members where player_id = $1)", [playerId]);
  else if (selfDelete) await q("update players set contact = '' where id = $1", [playerId]);
}

/** Make a one-time reset link for a member, to send them on WhatsApp. */
export async function makeResetLink(memberId: number): Promise<{ ok: boolean; url?: string; phone?: string; name?: string; confirm?: boolean; error?: string }> {
  await assertArea("admin");
  const me = await getMember();
  if (memberCan(me, "admin") && !(await recentlyConfirmed())) return { ok: false, confirm: true };
  const id = posInt(memberId);
  const r = id ? await q("select id, name, phone from members where id = $1 and status <> 'rejected'", [id]) : [];
  if (!r.length) return { ok: false, error: "That member no longer exists." };
  const url = await newResetLink(r[0].id, me?.id ?? null);
  await audit(me?.id ?? null, "reset_link", r[0].id);
  return { ok: true, url, phone: r[0].phone, name: r[0].name };
}

/** Accounts-only mode on/off. Turning it on needs the person doing it to be a signed-in admin, so nobody is locked out. */
export async function setAccounts(f: FormData) {
  const back = "/admin?tab=access";
  const on = s(f, "on") === "1";
  const actor = await adminActor(true, back);
  if (on && actor === null) redirect(withMsg(back, "err", "Sign in with your own admin account first, then turn this on."));
  await setSetting("accounts", on ? "on" : "off");
  await audit(actor, on ? "accounts_on" : "accounts_off", null);
  done();
  redirect(withMsg(back, "msg", on ? "Accounts are on. The shared passwords no longer work." : "Accounts are off. The shared passwords work again."));
}

/** Save my own name and phone. */
export async function updateMe(f: FormData) {
  const m = await getMember();
  if (!m) redirect("/signin?next=/me");
  const name = txt(f, "name", MAX.name);
  const phone = txt(f, "phone", 30);
  if (!name) redirect(withMsg("/me", "err", "Enter your full name."));
  if (phone == null || (phone && !/^[+\d][\d ()-]{6,}$/.test(phone))) redirect(withMsg("/me", "err", "Enter a valid phone number, or leave it empty."));
  await q("update members set name = $1, phone = $2 where id = $3", [name, phone, m.id]);
  redirect(withMsg("/me", "msg", "Saved"));
}

/** Delete my account (right to erasure). Needs my password. Nets and match history stay under the player's name. */
export async function deleteMyAccount(f: FormData) {
  const m = await getMember();
  if (!m) redirect("/signin");
  const key = limitKey("confirm-acct", m.email);
  const wait = await attempt(key);
  if (wait) redirect(withMsg("/me", "err", wait));
  const r = await q("select pw_hash from members where id = $1", [m.id]);
  if (!(await checkPw(String(f.get("password") ?? ""), r[0]?.pw_hash))) redirect(withMsg("/me", "err", "Wrong password. Your account was not deleted."));
  await clearFails(key);
  if (m.is_admin && m.status === "approved") {
    const others = await q("select 1 from members where is_admin and status = 'approved' and id <> $1 limit 1", [m.id]);
    if (!others.length) redirect(withMsg("/me", "err", "You're the only admin. Make someone else an admin first."));
  }
  await q("delete from members where id = $1", [m.id]);
  await tidyPlayer(m.player_id, true);
  await audit(null, "self_delete", m.id);
  await clearMemberCookie();
  redirect(withMsg("/signin", "msg", "Your account has been deleted."));
}


/** Put a rejected request back in Approvals (for a mistaken tap). */
export async function undoReject(f: FormData) {
  const back = "/admin?tab=approvals";
  const actor = await adminActor(false, back);
  const id = posInt(s(f, "id")) ?? 0;
  const r = await q("update members set status = 'pending', decided_at = null, decided_by = null where id = $1 and status = 'rejected' returning name", [id]);
  if (!r.length) redirect(withMsg(back, "err", "That request was already dealt with."));
  await audit(actor, "undo_reject", id);
  done();
  redirect(withMsg(back, "msg", `${r[0].name} is back in Approvals`));
}

/** This phone turned notifications on: remember where to send them. Only for approved members, only real push services. */
export async function savePushSubscription(sub: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }): Promise<{ ok: boolean; error?: string }> {
  const m = await getMember();
  if (!m || m.status !== "approved") return { ok: false, error: "Please sign in." };
  const endpoint = typeof sub?.endpoint === "string" ? sub.endpoint : "";
  const p256dh = typeof sub?.keys?.p256dh === "string" ? sub.keys.p256dh : "";
  const auth = typeof sub?.keys?.auth === "string" ? sub.keys.auth : "";
  if (!pushEndpointOk(endpoint) || !/^[\w-]{80,100}$/.test(p256dh) || !/^[\w-]{16,30}$/.test(auth))
    return { ok: false, error: "This browser's notification address wasn't accepted." };
  const n = await q("select count(*)::int as n from push_subscriptions where member_id = $1", [m.id]);
  if (n[0].n >= 10) await q("delete from push_subscriptions where id = (select min(id) from push_subscriptions where member_id = $1)", [m.id]);
  await q(
    `insert into push_subscriptions (member_id, endpoint, p256dh, auth) values ($1, $2, $3, $4)
     on conflict (endpoint) do update set member_id = excluded.member_id, p256dh = excluded.p256dh, auth = excluded.auth`,
    [m.id, endpoint, p256dh, auth],
  );
  return { ok: true };
}

/** This phone turned notifications off. */
export async function removePushSubscription(endpoint: unknown): Promise<{ ok: boolean }> {
  const m = await getMember();
  if (!m || typeof endpoint !== "string") return { ok: false };
  await q("delete from push_subscriptions where member_id = $1 and endpoint = $2", [m.id, endpoint]);
  return { ok: true };
}

// ---------------- Player: replies and "I've paid" ----------------
/** Where to come back to after a My Club button: only the My Club tabs. */
const clubBack = (f: FormData) => (["/club", "/club/payments"].includes(s(f, "back")) ? s(f, "back") : "/club");
// The player always comes from the signed-in account, never from the form.

async function meAsPlayer(): Promise<{ id: number; team_id: number } | null> {
  const m = await getMember();
  return m?.status === "approved" && m.player_id && m.team_id ? { id: m.player_id, team_id: m.team_id } : null;
}

/** A session this player may answer or pay for: their team's, or one they've been put on. */
async function mySession(p: { id: number; team_id: number }, sid: number) {
  return (
    await q(
      `select s.id, s.session_date::text as session_date, coalesce(s.fee, 0)::float8 as fee from sessions s
       where s.id = $1 and (s.team_id = $2 or exists (select 1 from session_players x where x.session_id = s.id and x.player_id = $3))`,
      [sid, p.team_id, p.id],
    )
  )[0] as { id: number; session_date: string; fee: number } | undefined;
}

/** Available / Not available for an upcoming session. Available puts them on the session list ("by player");
 *  Not available takes them off, unless the manager has already ticked them as came or paid. */
export async function replyNets(f: FormData) {
  const back = "/club";
  const p = await meAsPlayer();
  if (!p) redirect(withMsg(back, "err", "Your account isn't in a team yet."));
  const sid = posInt(s(f, "session")) ?? 0;
  const reply = s(f, "reply");
  if (reply !== "in" && reply !== "out") redirect(withMsg(back, "err", "Tap Available or Not available."));
  const ses = await mySession(p, sid);
  if (!ses) redirect(withMsg(back, "err", "That session isn't one of yours."));
  if (ses.session_date < today()) redirect(withMsg(back, "err", "That session has already happened."));
  await q(
    `insert into session_replies (session_id, player_id, reply) values ($1, $2, $3)
     on conflict (session_id, player_id) do update set reply = excluded.reply, at = now()`,
    [sid, p.id, reply],
  );
  if (reply === "in")
    await q(
      `insert into session_players (session_id, player_id, attended, paid, amount_paid, attended_by)
       values ($1, $2, false, false, 0, 'player') on conflict (session_id, player_id) do nothing`,
      [sid, p.id],
    );
  else
    await q(
      `delete from session_players where session_id = $1 and player_id = $2
         and not coalesce(attended, false) and not coalesce(paid, false) and coalesce(amount_paid, 0) = 0`,
      [sid, p.id],
    );
  done();
  redirect(withMsg(back, "msg", reply === "in" ? "You're in. See you there!" : "Thanks for letting us know"));
}

/** "I've paid" on the day of the session or after: marks them as came and paid in full, labelled "by player".
 *  The nets manager can change it; their change wins. */
export async function iPaid(f: FormData) {
  const back = clubBack(f);
  const p = await meAsPlayer();
  if (!p) redirect(withMsg(back, "err", "Your account isn't in a team yet."));
  const ses = await mySession(p, posInt(s(f, "session")) ?? 0);
  if (!ses) redirect(withMsg(back, "err", "That session isn't one of yours."));
  if (ses.session_date > today()) redirect(withMsg(back, "err", "You can mark it paid on the day of the session."));
  // Only for a session they went to: ticked as came, or said Available and not marked absent by the manager.
  const went = await q(
    `select 1 from sessions s
     left join session_players sp on sp.session_id = s.id and sp.player_id = $2
     left join session_replies r on r.session_id = s.id and r.player_id = $2
     where s.id = $1 and ${ATTENDED}`,
    [ses.id, p.id],
  );
  if (!went.length) redirect(withMsg(back, "err", "You weren't marked as there for that session. Ask the nets manager if that's wrong."));
  await q(
    `insert into session_players (session_id, player_id, attended, paid, amount_paid, paid_date, attended_by, paid_by, paid_marked_at)
     values ($1, $2, true, true, $3, $4::date, 'player', 'player', now())
     on conflict (session_id, player_id) do update set
       attended = true,
       attended_by = case when coalesce(session_players.attended, false) then session_players.attended_by else 'player' end,
       paid = true, amount_paid = greatest(coalesce(session_players.amount_paid, 0), $3), paid_date = $4::date,
       paid_by = 'player', paid_marked_at = now()
     where not coalesce(session_players.paid, false)`,
    [ses.id, p.id, ses.fee, today()],
  );
  done();
  redirect(withMsg(back, "msg", "Thanks! Marked as paid"));
}

/** Undo the player's own "I've paid" (only while it's still theirs, not after the manager has changed it). */
export async function undoIPaid(f: FormData) {
  const back = clubBack(f);
  const p = await meAsPlayer();
  if (!p) redirect(withMsg(back, "err", "Your account isn't in a team yet."));
  const r = await q(
    `update session_players set paid = false, amount_paid = 0, paid_date = null, paid_by = null, paid_marked_at = null,
       attended = case when attended_by = 'player' then false else attended end,
       attended_by = case when attended_by = 'player' then null else attended_by end
     where session_id = $1 and player_id = $2 and paid_by = 'player' returning id`,
    [posInt(s(f, "session")) ?? 0, p.id],
  );
  if (!r.length) redirect(withMsg(back, "err", "That payment was already confirmed by the nets manager."));
  done();
  redirect(withMsg(back, "msg", "Undone"));
}

// ---------------- Team: match fee payments ----------------
/** Captain ticks Paid / unticks for picked players. Paid = the match fee in full; the captain's change always wins. */
export async function saveMatchPayments(mid: number, rows: { id: number; paid: boolean }[]): Promise<{ ok: boolean; changed: number; error?: string }> {
  await assertArea("team");
  if (!posInt(mid) || !Array.isArray(rows) || rows.length > 100) return { ok: false, changed: 0, error: "Something went wrong. Reload and try again." };
  const m = (await q("select coalesce(fee, 0)::float8 as fee from matches where id = $1", [mid]))[0];
  if (!m) return { ok: false, changed: 0, error: "This match day no longer exists." };
  const want = new Map<number, boolean>();
  for (const r of rows) if (r && posInt(r.id)) want.set(r.id, Boolean(r.paid));
  const cur = await q("select id, coalesce(paid, false) as paid from match_players where match_id = $1 and id = any($2::int[])", [mid, [...want.keys()]]);
  const flip = cur.filter((r) => want.get(r.id as number) !== r.paid);
  const on = flip.filter((r) => !r.paid).map((r) => r.id as number);
  const off = flip.filter((r) => r.paid).map((r) => r.id as number);
  if (on.length)
    await q(
      `update match_players set paid = true, amount_paid = $3, paid_date = $4::date, paid_by = 'captain', paid_marked_at = now()
       where match_id = $1 and id = any($2::int[])`,
      [mid, on, m.fee, today()],
    );
  if (off.length)
    await q(
      `update match_players set paid = false, amount_paid = 0, paid_date = null, paid_by = 'captain', paid_marked_at = now()
       where match_id = $1 and id = any($2::int[])`,
      [mid, off],
    );
  if (flip.length) done();
  return { ok: true, changed: flip.length };
}

/** Player: "I've paid" for a match they were picked for, from match day. */
export async function iPaidMatch(f: FormData) {
  const back = "/club/payments";
  const p = await meAsPlayer();
  if (!p) redirect(withMsg(back, "err", "Your account isn't in a team yet."));
  const r = await q(
    `update match_players mp set paid = true, amount_paid = coalesce(m.fee, 0), paid_date = $3::date, paid_by = 'player', paid_marked_at = now()
     from matches m
     where m.id = mp.match_id and mp.match_id = $1 and mp.player_id = $2 and m.match_date <= $3::date
       and coalesce(m.fee, 0) > 0 and not coalesce(mp.paid, false)
     returning mp.id`,
    [posInt(s(f, "match")) ?? 0, p.id, today()],
  );
  if (!r.length) redirect(withMsg(back, "err", "That match fee isn't due from you, or it's already paid."));
  done();
  redirect(withMsg(back, "msg", "Thanks! Marked as paid"));
}

/** Undo the player's own match "I've paid", while the captain hasn't changed it. */
export async function undoIPaidMatch(f: FormData) {
  const back = "/club/payments";
  const p = await meAsPlayer();
  if (!p) redirect(withMsg(back, "err", "Your account isn't in a team yet."));
  const r = await q(
    `update match_players set paid = false, amount_paid = 0, paid_date = null, paid_by = null, paid_marked_at = null
     where match_id = $1 and player_id = $2 and paid_by = 'player' returning id`,
    [posInt(s(f, "match")) ?? 0, p.id],
  );
  if (!r.length) redirect(withMsg(back, "err", "That payment was already confirmed by the captain."));
  done();
  redirect(withMsg(back, "msg", "Undone"));
}
