import "server-only";
import ExcelJS from "exceljs";
import { q } from "./db";
import { getSession } from "./data";
import { calc, type RawRow } from "./rules";

export const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const DRIVE_KEYS = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN", "DRIVE_FOLDER_ID"] as const;
export const driveReady = () => DRIVE_KEYS.every((k) => Boolean(process.env[k]));

/** The session's spreadsheet (Session + Players sheets) and its file name, same layout as the old app. */
export async function sessionXlsx(sid: number): Promise<{ name: string; data: Buffer } | null> {
  const s = await getSession(sid);
  if (!s) return null;
  const raw = (await q(
    `select sp.id, sp.session_id, 0 as team_id, '' as team, $2::text as session_date, '' as venue, $3::float8 as fee,
            sp.player_id, p.name as player, coalesce(sp.attended, false) as attended, coalesce(sp.paid, false) as paid,
            coalesce(sp.amount_paid, 0)::float8 as amount_paid, sp.paid_date::text as paid_date
     from session_players sp join players p on p.id = sp.player_id where sp.session_id = $1 order by p.name`,
    [sid, s.session_date, s.fee],
  )) as RawRow[];
  const rows = raw.map((r) => calc(r));
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + f(r), 0);

  const wb = new ExcelJS.Workbook();
  const info = wb.addWorksheet("Session");
  info.columns = [
    { header: "Field", key: "f", width: 20 },
    { header: "Value", key: "v", width: 30 },
  ];
  info.addRows([
    ["Date", s.session_date],
    ["Venue", s.venue],
    ["Fee per player (£)", s.fee],
    ["Notes", s.notes],
    ["Players", rows.length],
    ["Attended", rows.filter((r) => r.attended).length],
    ["Expected (£)", sum((r) => r.expected)],
    ["Collected (£)", sum((r) => r.amount_paid)],
    ["Outstanding (£)", sum((r) => r.outstanding)],
  ]);
  const pl = wb.addWorksheet("Players");
  pl.columns = [
    { header: "Player", key: "player", width: 24 },
    { header: "Attended", key: "attended", width: 10 },
    { header: "Paid", key: "paid", width: 8 },
    { header: "Amount paid (£)", key: "amount_paid", width: 16, style: { numFmt: "0.00" } },
    { header: "Paid on", key: "paid_date", width: 12 },
    { header: "Outstanding (£)", key: "outstanding", width: 16, style: { numFmt: "0.00" } },
    { header: "Status", key: "status", width: 22 },
  ];
  for (const r of rows) pl.addRow({ ...r, paid_date: r.paid_date ?? "" });
  for (const ws of [info, pl]) ws.getRow(1).font = { bold: true };

  const venue = s.venue.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "session";
  return { name: `Nets_${s.session_date}_${venue}.xlsx`, data: Buffer.from(await wb.xlsx.writeBuffer()) };
}

/** Save (or overwrite) the file in the club's Drive folder using an OAuth refresh token. Returns its web link. */
export async function driveUpload(name: string, data: Buffer): Promise<string> {
  const env = (k: (typeof DRIVE_KEYS)[number]) => process.env[k]!;
  const tok = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: env("GOOGLE_CLIENT_ID"),
      client_secret: env("GOOGLE_CLIENT_SECRET"),
      refresh_token: env("GOOGLE_REFRESH_TOKEN"),
      grant_type: "refresh_token",
    }),
  });
  if (!tok.ok) throw new Error("Google sign-in failed. Check the Google settings.");
  const h = { Authorization: `Bearer ${(await tok.json()).access_token}` };
  const folder = env("DRIVE_FOLDER_ID");
  const esc = (v: string) => v.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const found = await fetch(
    "https://www.googleapis.com/drive/v3/files?" +
      new URLSearchParams({
        q: `name = '${esc(name)}' and '${esc(folder)}' in parents and trashed = false`,
        fields: "files(id)",
        supportsAllDrives: "true",
        includeItemsFromAllDrives: "true",
      }),
    { headers: h },
  );
  if (!found.ok) throw new Error("Couldn't reach the Drive folder.");
  const files: { id: string }[] = (await found.json()).files ?? [];
  const meta = files.length ? { name } : { name, parents: [folder] };
  const b = "nm-boundary-7f3a";
  const body = Buffer.concat([
    Buffer.from(`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${XLSX}\r\n\r\n`),
    data,
    Buffer.from(`\r\n--${b}--`),
  ]);
  const url =
    "https://www.googleapis.com/upload/drive/v3/files" +
    (files.length ? `/${files[0].id}` : "") +
    "?uploadType=multipart&fields=id,webViewLink&supportsAllDrives=true";
  const r = await fetch(url, { method: files.length ? "PATCH" : "POST", body, headers: { ...h, "Content-Type": `multipart/related; boundary=${b}` } });
  if (!r.ok) throw new Error("Google Drive refused the upload.");
  return (await r.json()).webViewLink ?? "";
}
