// Business rules shared by every screen. Only players who attended owe the session fee;
// everyone else gets a separate status so they never show as outstanding.
export const PAID = "Paid";
export const PART = "Part paid";
export const PENDING = "Payment pending";
export const NO_FEE = "Nothing due";
export const ABSENT = "Did not attend";
export const ABSENT_PAID = "Did not attend · paid";
export const UPCOMING = "Upcoming";
export const STATUS_ORDER = [PENDING, PART, PAID, NO_FEE, ABSENT_PAID, ABSENT, UPCOMING];

export const ROLES: Record<string, string> = { bat: "Bat", ball: "Ball", both: "All-rounder" };

export type RawRow = {
  id: number;
  session_id: number;
  team_id: number;
  team: string;
  session_date: string;
  venue: string;
  fee: number;
  start_time?: string;
  end_time?: string;
  player_id: number;
  player: string;
  attended: boolean;
  paid: boolean;
  amount_paid: number;
  paid_date: string | null;
};
export type CalcRow = RawRow & { expected: number; outstanding: number; status: string };

// Club is UK based: use London's calendar date, not the server's (which is UTC on most hosts).
const LONDON = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" });
export function today(): string {
  return LONDON.format(new Date());
}

export function calc(r: RawRow, now = today()): CalcRow {
  const fee = Number(r.fee) || 0;
  const amt = Number(r.amount_paid) || 0;
  const expected = r.attended ? fee : 0;
  const outstanding = r.paid ? 0 : Math.max(0, expected - amt);
  let status: string;
  if (r.attended && outstanding > 0) status = amt > 0 ? PART : PENDING;
  else if (r.attended) status = expected > 0 ? PAID : NO_FEE;
  else if (r.session_date > now) status = UPCOMING;
  else status = amt > 0 ? ABSENT_PAID : ABSENT;
  return { ...r, fee, amount_paid: amt, expected, outstanding, status };
}

export const owes = (s: string) => s === PENDING || s === PART;
