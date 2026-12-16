export const money = (n: number) =>
  "£" + (Number(n) || 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const D = (s: string) => new Date(`${s}T12:00:00Z`);

export const dayLabel = (s: string) =>
  D(s).toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
export const shortDate = (s: string | null | undefined) =>
  s ? D(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : "—";
export const mon = (s: string) => D(s).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
export const dd = (s: string) => D(s).toLocaleDateString("en-GB", { day: "2-digit", timeZone: "UTC" });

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
