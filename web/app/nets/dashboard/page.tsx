import AttendanceShare from "@/components/AttendanceShare";
import Shell from "@/components/Shell";
import QuerySelect from "@/components/QuerySelect";
import { Chevron, Send } from "@/components/Icons";
import { Bar, Empty, Metric, Pill, SectionTitle } from "@/components/ui";
import { requireArea } from "@/lib/auth";
import { allRows, getPlayers, getTeams } from "@/lib/data";
import { addDays, dayLabel, money, shortDate } from "@/lib/format";
import { today } from "@/lib/rules";

const RANGES = [
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 3 months" },
  { value: "year", label: "This year" },
  { value: "all", label: "All time" },
];
const THR = 60; // flag attendance below this %
const MIN_HELD = 3; // only flag low attendance once this many sessions have been held in the dates
/** Attendance colour: under 30% crimson (Rare), 30–59% amber (Occasional), 60% and over teal (Regular). */
const attTone = (pct: number) => (pct < 30 ? "red" : pct < THR ? "orange" : "green");
// Percentages use exactly the same colours as their bars, so the two always match.
const ATT_TEXT = { red: "text-[#F43F5E]", orange: "text-[#F59E0B]", green: "text-club" } as const;
const ATT_KEY = [
  { text: "Regular", range: "60% and over", bg: "bg-club text-onclub" },
  { text: "Occasional", range: "30% to 59%", bg: "bg-[#F59E0B] text-[#2A1606]" },
  { text: "Rare", range: "under 30%", bg: "bg-[#F43F5E] text-[#fff]" },
];

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  await requireArea("nets", "/nets/dashboard");
  const teams = await getTeams();
  if (!teams.length)
    return (
      <Shell section="nets" active="/nets/dashboard">
        <Empty>No teams yet. An admin can add one in Admin › Teams.</Empty>
      </Shell>
    );
  const teamId = teams.find((t) => String(t.id) === sp.team)?.id;
  const range = RANGES.some((r) => r.value === sp.range) ? sp.range : "year";
  const now = today();
  const from = range === "all" ? "0000-01-01" : range === "year" ? `${now.slice(0, 4)}-01-01` : addDays(now, -Number(range));

  const [rows0, players] = await Promise.all([allRows(teamId, { from: range === "all" ? undefined : from, to: now }), Promise.all((teamId ? teams.filter((t) => t.id === teamId) : teams).map((t) => getPlayers(t.id)))]);
  // Only sessions that have happened count; upcoming ones are left out.
  const rows = rows0.filter((r) => r.session_date >= from && r.session_date <= now);
  const multi = !teamId && teams.length > 1;
  const teamName = new Map(teams.map((t) => [t.id, t.name]));

  const sessionsByTeam = new Map<number, Set<number>>();
  for (const r of rows) {
    if (!sessionsByTeam.has(r.team_id)) sessionsByTeam.set(r.team_id, new Set());
    sessionsByTeam.get(r.team_id)!.add(r.session_id);
  }
  const held = [...sessionsByTeam.values()].reduce((a, s) => a + s.size, 0);
  const attendances = rows.filter((r) => r.attended).length;
  const collected = rows.reduce((a, r) => a + r.amount_paid, 0);
  const outstanding = rows.reduce((a, r) => a + r.outstanding, 0);

  type G = { id: number; name: string; contact: string; team: string; total: number; attended: number; expected: number; paid: number; owed: number; owedN: number; oldest: string | null; pct: number };
  const stats = new Map<number, G>();
  for (const p of players.flat()) {
    const total = sessionsByTeam.get(p.team_id)?.size ?? 0;
    stats.set(p.id, { id: p.id, name: p.name, contact: p.contact, team: teamName.get(p.team_id) ?? "", total, attended: 0, expected: 0, paid: 0, owed: 0, owedN: 0, oldest: null, pct: 0 });
  }
  const seen = new Set<number>();
  for (const r of rows) {
    const g = stats.get(r.player_id);
    if (!g) continue;
    seen.add(r.player_id);
    if (r.attended) g.attended += 1;
    g.expected += r.expected;
    g.paid += r.amount_paid;
    if (r.outstanding > 0) {
      g.owed += r.outstanding;
      g.owedN += 1;
      if (!g.oldest || r.session_date < g.oldest) g.oldest = r.session_date;
    }
  }
  const active = new Set(players.flat().filter((p) => p.active).map((p) => p.id));
  const list = [...stats.values()]
    .filter((g) => active.has(g.id) || seen.has(g.id))
    .map((g) => ({ ...g, pct: g.total ? Math.round((100 * g.attended) / g.total) : 0 }));

  const owing = list.filter((g) => g.owed > 0).sort((a, b) => b.owed - a.owed || (a.oldest ?? "").localeCompare(b.oldest ?? ""));
  const flagged = list
    .filter((g) => g.owed > 0 || (g.total >= MIN_HELD && g.pct < THR))
    .map((g) => {
      const low = g.total >= MIN_HELD && g.pct < THR;
      return { ...g, reason: low && g.owed > 0 ? "Low attendance · Payment pending" : low ? "Low attendance" : "Payment pending" };
    })
    .sort((a, b) => b.owed - a.owed || a.pct - b.pct);
  const byAtt = [...list].sort((a, b) => b.pct - a.pct || b.attended - a.attended);
  const label = (g: G) => (multi ? `${g.name} (${g.team})` : g.name);
  const qs = teamId ? `?team=${teamId}` : "";

  // For the WhatsApp report image.
  const first = rows.reduce<string | null>((m, r) => (!m || r.session_date < m ? r.session_date : m), null);
  const start = range === "all" ? first : from;
  const rangeLabel = RANGES.find((r) => r.value === range)!.label;
  const period = start ? `${rangeLabel} · ${shortDate(start)} – ${shortDate(now)} ${now.slice(0, 4)}` : rangeLabel;

  return (
    <Shell section="nets" active="/nets/dashboard" qs={qs}>
      <div className={`grid gap-2.5 ${teams.length > 1 ? "grid-cols-2" : ""}`}>
        <QuerySelect name="range" label="Dates" value={range} options={RANGES} />
        {teams.length > 1 && (
          <QuerySelect name="team" label="Team" value={teamId ?? "all"} options={[{ value: "all", label: "All teams" }, ...teams.map((t) => ({ value: t.id, label: t.name }))]} />
        )}
      </div>

      <div className="stagger grid grid-cols-2 gap-2.5">
        <Metric label="Sessions held" value={held} />
        <Metric label="Attendances" value={attendances} />
        <Metric label="Collected" value={money(collected)} tone="green" />
        <Metric label="Outstanding" value={money(outstanding)} tone={outstanding ? "red" : undefined} />
      </div>

      <SectionTitle right={owing.length ? `${owing.length} ${owing.length === 1 ? "player" : "players"}` : undefined}>Pending payments</SectionTitle>
      {owing.length === 0 ? (
        <Empty>Nobody owes anything for these dates.</Empty>
      ) : (
        <Table
          head={["Player", "Sessions", "Oldest", "Owed"]}
          rows={owing.map((g) => [
            label(g),
            String(g.owedN),
            shortDate(g.oldest),
            <span key="o" className="inline-flex items-center justify-end gap-2">
              <b className="text-club-red">{money(g.owed)}</b>
              <a
                href={nudgeLink(g)}
                target="_blank"
                rel="noopener"
                aria-label={`Send ${g.name} a payment reminder on WhatsApp`}
                title="Nudge on WhatsApp"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-club/10 text-club transition active:scale-90"
              >
                <Send className="h-4 w-4" />
              </a>
            </span>,
          ])}
          foot={["Total", String(owing.reduce((a, g) => a + g.owedN, 0)), "", money(owing.reduce((a, g) => a + g.owed, 0))]}
        />
      )}

      <SectionTitle right={held >= MIN_HELD ? `Below ${THR}% or owing` : "Owing"}>Needs attention</SectionTitle>
      {flagged.length === 0 ? (
        <Empty>Nobody needs attention for these dates.</Empty>
      ) : (
        <Table
          head={["Player · reason", "Attended", "Owed"]}
          rows={flagged.map((g) => [
            <div key="p" className="flex flex-col items-start gap-1">
              {label(g)}
              <Pill kind={g.owed ? "due" : "part"}>{g.reason}</Pill>
            </div>,
            `${g.attended}/${g.total} · ${g.pct}%`,
            g.owed ? money(g.owed) : "–",
          ])}
        />
      )}

      <SectionTitle right="Out of sessions held">Attendance by player</SectionTitle>
      {byAtt.length === 0 ? (
        <Empty>No players yet.</Empty>
      ) : (
        <section className="glass flex flex-col gap-3 p-4">
          {/* Tiny colour key: just for identification. */}
          <div className="-mb-1 flex justify-end gap-1" aria-label="Colour key">
            {ATT_KEY.map((k) => (
              <span key={k.text} title={k.range} aria-label={`${k.text}: ${k.range}`} className={`rounded-[5px] px-1.5 py-[1px] text-[10px] font-semibold leading-[14px] ${k.bg}`}>
                {k.text}
              </span>
            ))}
          </div>
          {byAtt.map((g) => (
            <div key={g.id}>
              <div className="mb-1 flex justify-between text-[15px]">
                <span className="truncate font-semibold">{label(g)}</span>
                <span className="shrink-0 tabular-nums text-club-muted">
                  {g.attended}/{g.total} · <strong className={`font-semibold ${ATT_TEXT[attTone(g.pct)]}`}>{g.pct}%</strong>
                </span>
              </div>
              <Bar pct={g.pct} tone={attTone(g.pct)} />
            </div>
          ))}
        </section>
      )}
      {byAtt.length > 0 && (
        <AttendanceShare
          rows={byAtt.map((g) => ({ name: label(g), attended: g.attended, total: g.total, pct: g.pct }))}
          team={teamId ? (teamName.get(teamId) ?? "") : "All teams"}
          period={period}
          asOf={dayLabel(now).replace(",", "")}
          fileDate={now}
          held={held}
        />
      )}

      {/* Full table on request: closed by default to keep the screen short. */}
      {byAtt.length > 0 && (
        <details className="group">
          <summary className="glass flex cursor-pointer list-none items-center gap-2 px-4 py-3 transition active:scale-[.99] [&::-webkit-details-marker]:hidden">
            <span className="h2 flex-1">Player statistics</span>
            <span className="text-[13px] text-club-muted">
              <span className="group-open:hidden">Show</span>
              <span className="hidden group-open:inline">Hide</span> {byAtt.length} players
            </span>
            <Chevron className="h-4 w-4 text-club-muted transition-transform duration-200 group-open:rotate-90" />
          </summary>
          <div className="animate-rise mt-3">
            <Table
              head={["Player", "Came", "Expected", "Paid", "Owed"]}
              rows={byAtt.map((g) => [label(g), `${g.attended}/${g.total}`, money(g.expected), money(g.paid), g.owed ? money(g.owed) : "–"])}
            />
          </div>
        </details>
      )}
      <p className="px-1 text-[13px] leading-relaxed text-club-muted">
        Attendance % = sessions attended ÷ sessions the team held in these dates. Upcoming sessions are left out. Only players who attended owe
        the fee, so missed sessions never count as owed.
      </p>
    </Shell>
  );
}

/** WhatsApp link with a friendly reminder, straight to the player's number when it looks like a phone number. */
function nudgeLink(g: { name: string; contact: string; owed: number; owedN: number; oldest: string | null }) {
  const first = g.name.split(" ")[0];
  const text = `Hi ${first}, a friendly reminder from MK Rifles CC: you have ${money(g.owed)} outstanding for ${g.owedN} nets ${
    g.owedN === 1 ? "session" : "sessions"
  }${g.oldest ? ` (since ${shortDate(g.oldest)})` : ""}. Thanks!`;
  let d = (g.contact || "").replace(/[^\d+]/g, "").replace(/^\+/, "").replace(/^00/, "");
  if (d.startsWith("0")) d = "44" + d.slice(1); // UK number written as 07…
  const to = /^\d{10,15}$/.test(d) ? d : "";
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

function Table({ head, rows, foot }: { head: string[]; rows: React.ReactNode[][]; foot?: React.ReactNode[] }) {
  return (
    <section className="glass overflow-x-auto">
      <table className="w-full text-[15px]">
        <thead>
          <tr className="text-left text-[11px] font-bold uppercase tracking-wide text-club-muted">
            {head.map((h, i) => (
              <th key={h} className={`whitespace-nowrap px-3 py-2.5 first:pl-4 ${i > 0 ? "text-right" : ""} ${i === head.length - 1 ? "pr-4" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, j) => (
            <tr key={j} className="border-t border-club/10">
              {r.map((c, i) => (
                <td key={i} className={`px-3 py-2.5 first:pl-4 ${i === 0 ? "font-semibold" : "whitespace-nowrap text-right tabular-nums"} ${i === r.length - 1 ? "pr-4" : ""}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {foot && (
          <tfoot>
            <tr className="border-t-2 border-club/20 font-bold">
              {foot.map((c, i) => (
                <td key={i} className={`px-3 py-2.5 first:pl-4 ${i > 0 ? "text-right tabular-nums" : ""} ${i === foot.length - 1 ? "pr-4" : ""}`}>
                  {c}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </section>
  );
}
