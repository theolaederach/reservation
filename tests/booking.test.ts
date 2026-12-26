import assert from "node:assert/strict";
import { test } from "node:test";
import { buildIcs } from "../lib/booking/ics.ts";
import { buildChangeMail, buildFarmMail } from "../lib/mail/reservation.ts";
import type { Reservation } from "../lib/booking/reservations.ts";
import { getQuotes } from "../lib/booking/pricing.ts";
import type { Party, Rate } from "../lib/booking/pricing.ts";
import { getStartTimes } from "../lib/booking/slots.ts";
import type { SlotRules } from "../lib/booking/slots.ts";
import { formatDate, formatDuration, formatPrice, formatTime, parseDuration } from "../lib/format.ts";
import { addMonths, datesOfMonth, farmToday, isoWeekday, isValidDate, toInstant } from "../lib/booking/time.ts";

const NOBODY: Party = { babies: 0, children: 0, teens: 0, adults: 0, seniors: 0 };
const RATE: Rate = {
  durationMinutes: 60, minPeople: 1, maxPeople: 20, maxChildren: null, baseCents: 0, minimumCents: 0,
  includedChildren: 0, includedAdults: 0, extraChildCents: 0, extraAdultCents: 0, isDefault: true, notice: null,
};
const MORNING = [{ start: 600, end: 720 }];
const AFTERNOON = [{ start: 810, end: 1110 }];
const rules = (durationMinutes: number): SlotRules => ({
  durationMinutes, shortestMinutes: 60, bufferMinutes: 30, stepMinutes: 30,
});

test("a morning visit starts at 10:00 or 11:00, never 10:30", () => {
  assert.deepEqual(getStartTimes(MORNING, [], rules(60)), [600, 660]);
});

test("an activity longer than the window is not offered", () => {
  assert.deepEqual(getStartTimes(MORNING, [], rules(180)), []);
});

test("middle starts keep a useful gap on both sides", () => {
  // Gaps of at least 90 minutes are required before and after
  assert.deepEqual(getStartTimes(AFTERNOON, [], rules(60)), [810, 900, 930, 960, 1050]);
});

test("a booking keeps 30 free minutes on each side", () => {
  const starts: number[] = getStartTimes(AFTERNOON, [{ start: 930, end: 990 }], rules(60));
  assert.deepEqual(starts, [810, 840, 1020, 1050]);
});

test("babies are free and per-person prices respect the minimum", () => {
  const rate: Rate = { ...RATE, extraChildCents: 800, minimumCents: 16000 };
  assert.deepEqual(getQuotes([rate], { ...NOBODY, babies: 2 }), []);
  assert.equal(getQuotes([rate], { ...NOBODY, children: 5, babies: 2 })[0].priceCents, 16000);
  assert.equal(getQuotes([rate], { ...NOBODY, children: 20 })[0].priceCents, 16000);
});

test("invalid group sizes give no quote", () => {
  assert.deepEqual(getQuotes([RATE], { ...NOBODY, children: 5, adults: -1 }), []);
  assert.deepEqual(getQuotes([RATE], { ...NOBODY, children: 1.5 }), []);
});

test("local time follows daylight saving time", () => {
  assert.equal(toInstant("2027-01-15", 600).toISOString(), "2027-01-15T09:00:00.000Z");
  assert.equal(toInstant("2027-07-16", 600).toISOString(), "2027-07-16T08:00:00.000Z");
  assert.equal(toInstant("2027-03-28", 600).toISOString(), "2027-03-28T08:00:00.000Z");
});

test("dates are validated", () => {
  assert.equal(isValidDate("2027-02-29"), false);
  assert.equal(isValidDate("2028-02-29"), true);
  assert.equal(isValidDate("tomorrow"), false);
  assert.equal(isoWeekday("2027-01-17"), 7);
});

test("months and the farm's date are computed", () => {
  assert.equal(datesOfMonth("2028-02").length, 29);
  assert.equal(addMonths("2026-12", 1), "2027-01");
  assert.equal(addMonths("2027-01", -1), "2026-12");
  // 23:30 UTC is already the next day in Switzerland
  assert.equal(farmToday(new Date("2026-12-31T23:30:00Z")), "2027-01-01");
});

test("durations have a single address", () => {
  assert.equal(parseDuration("1h30"), 90);
  assert.equal(parseDuration("2h"), 120);
  for (const text of ["2h00", "90min", "1h5", "0h", "abc", "1h30/"]) assert.equal(parseDuration(text), null);
  assert.equal(formatDuration(75), "1h15");
  assert.equal(formatTime(605), "10h05");
  assert.equal(formatDate("2027-01-15"), "vendredi 15 janvier 2027");
  assert.equal(formatPrice(8250), "82.50 CHF");
});

const RESERVATION: Reservation = {
  id: 1, publicId: "abc", status: "confirmed", userId: 1, priceCents: 8000, expiresAt: null, slug: "atelier-etable",
  title: "Atelier étable, pierre de lait; découverte des animaux de la ferme", date: "2027-07-16", startMinute: 600,
  endMinute: 660, party: { ...NOBODY, adults: 2 }, options: [], customerMoves: 1, calendarSequence: 1, rescheduleUntil: null,
  contact: { name: "Marie <b>", email: "marie@example.com", phone: "0791234567", comment: "<script>\nBonjour" },
};

test("the calendar file follows the iCalendar format", () => {
  const ics: string = buildIcs(RESERVATION, new Date("2027-01-01T00:00:00Z"));
  assert.ok(ics.split("\r\n").every((line) => Buffer.byteLength(line) <= 75));
  const unfolded: string = ics.replace(/\r\n /g, "");
  assert.match(unfolded, /DTSTART:20270716T080000Z\r\nDTEND:20270716T090000Z/);
  assert.match(unfolded, /SUMMARY:Atelier étable\\, pierre de lait\\; découverte/);
});

test("customer text is escaped in emails", () => {
  const mail = buildFarmMail(RESERVATION, "farm@example.com", true);
  assert.ok(!mail.html.includes("<script>") && !mail.html.includes("<b>"));
  assert.match(mail.subject, /^\[TEST\] /);
});

test("the refund email says when the reservation is cancelled", () => {
  const refund = { kind: "refunded", amountCents: 3050, isOnline: true } as const;
  assert.match(buildChangeMail(RESERVATION, { ...refund, isCancelled: true }).text, /30\.50 CHF[^]*Votre réservation est annulée/);
  assert.doesNotMatch(buildChangeMail(RESERVATION, { ...refund, isCancelled: false }).text, /est annulée/);
});
