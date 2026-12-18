import assert from "node:assert/strict";
import test from "node:test";
import { groupMessage, paymentReminder, waLink } from "../../lib/whatsapp.ts";

test("payment reminders name each unpaid session by its full date", () => {
  assert.equal(
    paymentReminder("Vibin CT", [{ date: "2026-12-16", amount: 4 }]),
    "Hi Vibin, a friendly reminder from MK Rifles CC: you have £4.00 outstanding for the nets session on Wed, 16 Dec 2026. Thanks!",
  );
  assert.equal(
    paymentReminder("Vibin", [{ date: "2026-12-16", amount: 4, start: "19:00", end: "21:30" }]),
    "Hi Vibin, a friendly reminder from MK Rifles CC: you have £4.00 outstanding for the nets session on Wed, 16 Dec 2026, 7pm – 9:30pm. Thanks!",
  );
  const two = paymentReminder("Sam", [{ date: "2026-12-16", amount: 4 }, { date: "2026-12-09", amount: 8 }]);
  assert.equal(two, "Hi Sam, a friendly reminder from MK Rifles CC: you have £12.00 outstanding for 2 nets sessions:\n• Wed, 09 Dec 2026: £8.00\n• Wed, 16 Dec 2026: £4.00\nThanks!");
});

test("WhatsApp links go to the player's number when there is one, else to the chat picker", () => {
  assert.match(waLink("hi", "07700 900123"), /^https:\/\/wa\.me\/447700900123\?text=hi$/);
  assert.match(waLink("hi", "+44 7700 900123"), /wa\.me\/447700900123\?/);
  assert.match(waLink("a & b", ""), /^https:\/\/wa\.me\/\?text=a%20%26%20b$/);
  assert.match(waLink("hi", "sam@club.test"), /wa\.me\/\?text/);
});

test("group messages: upcoming asks for replies, past reminds without naming anyone", () => {
  const up = groupMessage({ session_date: "2026-12-19", start_time: "18:00", end_time: "20:00", venue: "Indoor school", fee: 8, owed: 0, due: 0, upcoming: true }, { yes: 13, no: 1 }, "https://x.test");
  assert.equal(up, "🏏 MK Rifles CC nets\nSat, 19 Dec 2026, 6pm – 8pm · Indoor school · £8.00\n\n13 available so far, 1 not. Please reply Available or Not available in the app: https://x.test/club");
  const past = groupMessage({ session_date: "2026-12-16", venue: "", fee: 4, owed: 3, due: 12, upcoming: false }, { yes: 0, no: 0 }, "https://x.test");
  assert.match(past, /Wed, 16 Dec 2026 · Nets · £4\.00/);
  assert.match(past, /3 players still have £12\.00 to pay in total/);
  assert.match(past, /https:\/\/x\.test\/club\/payments/);
});

test("session times read naturally", async () => {
  const { clock, timeLabel, whenLabel } = await import("../../lib/format.ts");
  assert.deepEqual(["00:00", "09:15", "12:00", "19:00", "23:45"].map(clock), ["12am", "9:15am", "12pm", "7pm", "11:45pm"]);
  assert.equal(timeLabel("19:00", "21:00"), "7pm – 9pm");
  assert.equal(timeLabel("19:00", ""), "from 7pm");
  assert.equal(timeLabel("", ""), "");
  assert.equal(whenLabel("2026-12-19", "", ""), "Sat, 19 Dec 2026");
});
