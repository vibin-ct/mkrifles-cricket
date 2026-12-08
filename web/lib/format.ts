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
