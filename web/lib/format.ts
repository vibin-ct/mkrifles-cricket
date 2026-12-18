/* Dates and money are formatted by hand. toLocaleDateString builds a whole new formatter on every call, and
   on a page with many rows that took most of the server's time. Same text as before ("Sat, 05 Sept 2026"). */
const GBP = new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const money = (n: number) => "£" + GBP.format(Number(n) || 0);

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sept", "Oct", "Nov", "Dec"];
const D = (s: string) => new Date(`${s}T12:00:00Z`);

/** s is always a YYYY-MM-DD date from the database. */
export const mon = (s: string) => MONTHS[Number(s.slice(5, 7)) - 1];
export const dd = (s: string) => s.slice(8, 10);
export const dayLabel = (s: string) => `${DAYS[D(s).getUTCDay()]}, ${dd(s)} ${mon(s)} ${s.slice(0, 4)}`;
export const shortDate = (s: string | null | undefined) => (s ? `${Number(dd(s))} ${mon(s)}` : "—");

/** "Today", "Tomorrow", "In 3 days" (up to a week ahead, else "In 2 weeks"). */
export function untilLabel(s: string, now: string): string {
  const n = Math.round((D(s).getTime() - D(now).getTime()) / 864e5);
  return n <= 0 ? "Today" : n === 1 ? "Tomorrow" : n < 14 ? `In ${n} days` : `In ${Math.floor(n / 7)} weeks`;
}

export const addDays = (s: string, n: number) => {
  const d = D(s);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

/** Club names as clubs write them: "Bedford cc" -> "Bedford CC", "st albans cc" -> "St Albans CC".
 *  A name typed with its own capitals keeps them; only CC and XI are always put right. */
export function tidyClub<T extends string | null | undefined>(name: T): T {
  if (!name) return name;
  const typed = /\p{Lu}/u.test(name);
  return name
    .split(" ")
    .map((w, i) => {
      if (/^(cc|xi)$/i.test(w)) return w.toUpperCase();
      if (typed || !/^\p{Ll}[\p{Ll}'’-]*$/u.test(w) || (i > 0 && /^(and|of|the|in|on|at|upon|de)$/.test(w))) return w;
      return w[0].toUpperCase() + w.slice(1);
    })
    .join(" ") as T;
}
/** For rows saved before names were tidied on saving. */
export const named = <R extends object>(rows: R[]) => rows.map((r) => ("opponent" in r ? { ...r, opponent: tidyClub(r.opponent as string) } : r));

/** "19:00" → "7pm", "19:30" → "7:30pm", "12:00" → "12pm". */
export function clock(t: string): string {
  const [h, m] = t.split(":").map(Number);
  if (!Number.isFinite(h)) return "";
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "am" : "pm"}`;
}
/** "7pm – 9pm", "from 7pm", or "" when the session has no time. */
export function timeLabel(start?: string, end?: string): string {
  if (!start) return "";
  return end ? `${clock(start)} – ${clock(end)}` : `from ${clock(start)}`;
}
/** "Sat, 19 Dec 2026, 7pm – 9pm" (just the date when there's no time). */
export function whenLabel(date: string, start?: string, end?: string): string {
  const t = timeLabel(start, end);
  return t ? `${dayLabel(date)}, ${t}` : dayLabel(date);
}
