/** Ready-made WhatsApp messages. The links open WhatsApp with the text filled in; nothing is sent until someone taps Send. */
import { money, whenLabel } from "./format.ts";

/** A WhatsApp link: to one person when the number looks real (UK 07… numbers made international), else WhatsApp's chat picker. */
export function waLink(text: string, phone = ""): string {
  let d = phone.replace(/[^\d+]/g, "").replace(/^\+/, "").replace(/^00/, "");
  if (d.startsWith("0")) d = "44" + d.slice(1);
  const to = /^\d{10,15}$/.test(d) ? d : "";
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

/** A personal payment reminder, naming every unpaid session by its full date. */
export function paymentReminder(name: string, owed: { date: string; amount: number; start?: string; end?: string }[]): string {
  const first = name.trim().split(/\s+/)[0] || "there";
  const list = [...owed].sort((a, b) => a.date.localeCompare(b.date));
  const total = list.reduce((a, x) => a + x.amount, 0);
  if (list.length === 1)
    return `Hi ${first}, a friendly reminder from MK Rifles CC: you have ${money(total)} outstanding for the nets session on ${whenLabel(list[0].date, list[0].start, list[0].end)}. Thanks!`;
  return `Hi ${first}, a friendly reminder from MK Rifles CC: you have ${money(total)} outstanding for ${list.length} nets sessions:\n${list
    .map((x) => `• ${whenLabel(x.date, x.start, x.end)}: ${money(x.amount)}`)
    .join("\n")}\nThanks!`;
}

/** For the club's WhatsApp group: an upcoming session asks for replies; a past one reminds who still owes, without names. */
export function groupMessage(
  s: { session_date: string; start_time?: string; end_time?: string; venue: string; fee: number; owed: number; due: number; upcoming: boolean },
  replies: { yes: number; no: number },
  app: string,
): string {
  const where = `${whenLabel(s.session_date, s.start_time, s.end_time)} · ${s.venue || "Nets"}${s.fee ? ` · ${money(s.fee)}` : ""}`;
  if (s.upcoming)
    return `🏏 MK Rifles CC nets\n${where}\n\n${replies.yes} available so far${replies.no ? `, ${replies.no} not` : ""}. Please reply Available or Not available in the app: ${app}/club`;
  return `🏏 MK Rifles CC nets\n${where}\n\n${s.owed} ${s.owed === 1 ? "player still has" : "players still have"} ${money(s.due)} to pay in total. If that's you, please pay and tap I've paid in the app: ${app}/club/payments\nThanks!`;
}
