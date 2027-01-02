import assert from "node:assert/strict";
import { describeAdultRule, getMinimumAdults } from "../lib/booking/adults.ts";
import { test } from "node:test";
import { buildGoogleCalendarUrl, buildIcs } from "../lib/booking/ics.ts";
import { MAIL_BAND } from "../lib/mail/band.ts";
import { buildChangeMail, buildFarmMail, buildFarmMoveMail } from "../lib/mail/reservation.ts";
import { getMoveRefusal } from "../lib/booking/reservations.ts";
import type { Reservation } from "../lib/booking/reservations.ts";
import { getQuotes } from "../lib/booking/pricing.ts";
import type { Party, Rate } from "../lib/booking/pricing.ts";
import { getStartTimes } from "../lib/booking/slots.ts";
import type { SlotRules } from "../lib/booking/slots.ts";
import { parseEvents, readCalendarData } from "../lib/farm-calendar/parse.ts";
import type { DayPeriod, ParsedEvents } from "../lib/farm-calendar/parse.ts";
import { formatDate, formatDuration, formatPrice, formatTime, parseDuration } from "../lib/format.ts";
import { addDays, addMonths, datesOfMonth, farmToday, isoWeekday, isValidDate, toFarmTime, toInstant } from "../lib/booking/time.ts";

const NOBODY: Party = { babies: 0, children: 0, juniors: 0, teens: 0, adults: 0 };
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

test("a family pays less for each child, and two adults are free with a child", () => {
  const rate: Rate = {
    ...RATE, durationMinutes: 120, maxPeople: 7, includedAdults: 2, extraChildCents: 4000, extraAdultCents: 4000,
    family: { thirdChildCents: 3000, nextChildCents: 2000 },
  };
  const price = (party: Partial<Party>): number | undefined => getQuotes([rate], { ...NOBODY, ...party })[0]?.priceCents;
  assert.deepEqual([1, 2, 3, 4, 7].map((children) => price({ children, adults: 2 })), [4000, 8000, 11000, 13000, 19000]);
  assert.equal(price({ children: 1, juniors: 1, teens: 1, adults: 1 }), 11000);
  assert.equal(price({ children: 1, adults: 3 }), 8000);
  // Without a paying child, nobody comes for free
  assert.equal(price({ adults: 2 }), 8000);
  assert.equal(price({ babies: 1, adults: 2 }), 8000);
  assert.equal(price({ children: 8, adults: 2 }), undefined);
  assert.equal(price({ children: 6, adults: 4 }), undefined);
  assert.equal(price({ adults: 8 }), undefined);
  assert.equal(price({ babies: 1 }), undefined);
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
  id: 1, activityId: 1, publicId: "abc", status: "confirmed", userId: 1, priceCents: 8000, expiresAt: null, slug: "atelier-etable",
  title: "Atelier étable, pierre de lait; découverte des animaux de la ferme", date: "2027-07-16", startMinute: 600,
  endMinute: 660, party: { ...NOBODY, adults: 2 }, isSession: false, audience: "public", offersInvitations: false, group: null, support: null, options: [], endsAtClosing: false, gift: null, customerMoves: 1, calendarSequence: 1, rescheduleUntil: null, arrivedAt: null, voucher: null,
  contact: { name: "Marie <b>", email: "marie@example.com", phone: "0791234567", comment: "<script>\nBonjour" },
};

test("the calendar file follows the iCalendar format", () => {
  const ics: string = buildIcs(RESERVATION, new Date("2027-01-01T00:00:00Z"));
  assert.ok(ics.split("\r\n").every((line) => Buffer.byteLength(line) <= 75));
  const unfolded: string = ics.replace(/\r\n /g, "");
  assert.match(unfolded, /DTSTART:20270716T080000Z\r\nDTEND:20270716T090000Z/);
  assert.match(unfolded, /SUMMARY:Atelier étable\\, pierre de lait\\; découverte/);
});

test("the Google Calendar link contains the event", () => {
  const url: URL = new URL(buildGoogleCalendarUrl(RESERVATION));
  assert.equal(url.origin, "https://calendar.google.com");
  assert.equal(url.searchParams.get("action"), "TEMPLATE");
  assert.equal(url.searchParams.get("dates"), "20270716T080000Z/20270716T090000Z");
  assert.ok(url.searchParams.get("text")?.startsWith(RESERVATION.title));
});

test("customer text is escaped in emails", () => {
  const mail = buildFarmMail(RESERVATION, "farm@example.com", true);
  assert.ok(!mail.html.includes("<script>") && !mail.html.includes("<b>"));
  assert.ok(mail.html.includes(MAIL_BAND));
  assert.match(mail.subject, /^\[TEST\] /);
});

test("the refund email says when the reservation is cancelled", () => {
  const refund = { kind: "refunded", amountCents: 3050, isOnline: true } as const;
  assert.match(buildChangeMail(RESERVATION, { ...refund, isCancelled: true }).text, /30\.50 CHF[^]*Votre réservation est annulée/);
  assert.doesNotMatch(buildChangeMail(RESERVATION, { ...refund, isCancelled: false }).text, /est annulée/);
});

test("the reason of a refused move is explained", () => {
  const settings = { bufferMinutes: 30, stepMinutes: 30, minNoticeHours: 12, moveNoticeHours: 4, holdMinutes: 15, maxCustomerMoves: 1 };
  const base = { ...RESERVATION, customerMoves: 0 };
  const early = new Date("2027-07-01T00:00:00Z");
  assert.equal(getMoveRefusal(base, settings, early), null);
  assert.equal(getMoveRefusal(base, settings, new Date("2027-07-16T04:00:00Z")), null);
  assert.equal(getMoveRefusal(base, settings, new Date("2027-07-16T04:00:01Z")), "too_late");
  assert.equal(getMoveRefusal(RESERVATION, settings, early), "already_moved");
  assert.equal(getMoveRefusal({ ...base, status: "cancelled" }, settings, early), "status");
  const postponed = { ...RESERVATION, status: "to_reschedule", rescheduleUntil: "2028-07-01" } as const;
  assert.equal(getMoveRefusal(postponed, settings, new Date("2028-07-01T12:00:00Z")), null);
  assert.equal(getMoveRefusal(postponed, settings, new Date("2028-07-02T12:00:00Z")), "too_late");
});

test("emails link to the reservation and give the farm the old date", () => {
  process.env.APP_URL = "https://example.com";
  const mail = buildChangeMail(RESERVATION, { kind: "postponed", until: "2028-07-16" });
  assert.ok(mail.text.includes("https://example.com/reservation/abc") && mail.html.includes('href="https://example.com/reservation/abc"'));
  assert.match(buildFarmMoveMail(RESERVATION, "farm@example.com", { date: "2027-07-14", startMinute: 810 }).text, /14 juillet 2027 à 13h30/);
});

test("instants become farm times on both sides of a clock change", () => {
  for (const [date, minute] of [["2027-01-15", 0], ["2027-07-15", 1439], ["2027-03-28", 240], ["2027-10-31", 240]] as const) {
    assert.deepEqual(toFarmTime(toInstant(date, minute)), { date, minute });
  }
  assert.equal(addDays("2027-02-28", 1), "2027-03-01");
  assert.equal(addDays("2027-01-01", -1), "2026-12-31");
});

/**
 * Read one or more events written with the given properties.
 *
 * Args :
 * events (string[][]): properties of each event.
 *
 * Return :
 * The events of 2027 (ParsedEvents)
 */
const parse = (...events: string[][]): ParsedEvents => parseEvents(
  [["BEGIN:VCALENDAR", ...events.flatMap((lines) => ["BEGIN:VEVENT", "UID:a", ...lines, "END:VEVENT"]), "END:VCALENDAR"].join("\r\n")],
  "2027-01-01", "2027-12-31",
);
const daysOf = (...lines: string[]): DayPeriod[] => parse(lines).events.flatMap((event) => event.days);
const closed = (date: string): DayPeriod => ({ date, startMinute: null, endMinute: null });

test("calendar events with times follow the farm's time zone", () => {
  assert.deepEqual(daysOf("DTSTART:20270115T090000Z", "DTEND:20270115T100000Z"), [{ date: "2027-01-15", startMinute: 600, endMinute: 660 }]);
  assert.deepEqual(daysOf("DTSTART:20270715T080000Z", "DURATION:PT1H30M"), [{ date: "2027-07-15", startMinute: 600, endMinute: 690 }]);
  assert.deepEqual(
    daysOf('DTSTART;TZID="Europe/Zurich":20270115T100000', "DTEND;TZID=Europe/Zurich:20270115T110000"),
    [{ date: "2027-01-15", startMinute: 600, endMinute: 660 }],
  );
  // From Friday 14:00 to Sunday 10:00
  assert.deepEqual(daysOf("DTSTART:20270115T130000Z", "DTEND:20270117T090000Z"), [
    { date: "2027-01-15", startMinute: 840, endMinute: 1440 },
    { date: "2027-01-16", startMinute: 0, endMinute: 1440 },
    { date: "2027-01-17", startMinute: 0, endMinute: 600 },
  ]);
  assert.equal(daysOf("DTSTART:20270115T130000Z", "DTEND:20270115T230000Z").length, 1);
});

test("the end of an all-day event is excluded", () => {
  assert.deepEqual(daysOf("DTSTART;VALUE=DATE:20270115", "DTEND;VALUE=DATE:20270117"), [closed("2027-01-15"), closed("2027-01-16")]);
  assert.deepEqual(daysOf("DTSTART;VALUE=DATE:20270115"), [closed("2027-01-15")]);
  assert.deepEqual(daysOf("DTSTART;VALUE=DATE:20270115", "DTEND;VALUE=DATE:20270115"), [closed("2027-01-15")]);
  assert.deepEqual(daysOf("DTSTART;VALUE=DATE:20261230", "DTEND;VALUE=DATE:20270102"), [closed("2027-01-01")]);
});

test("repetitions are separate, alarms are ignored and bad events are counted", () => {
  const { events, unreadable } = parse(
    ["DTSTART:20270115T090000Z", "DTEND:20270115T100000Z", "BEGIN:VALARM", "DURATION:PT5M", "SUMMARY:Alarme", "END:VALARM"],
    ["RECURRENCE-ID:20270122T090000Z", "SUMMARY:Foin\\, paille", " et grain", "DTSTART:20270122T090000Z", "DTEND:20270122T100000Z"],
    ["STATUS:CANCELLED", "DTSTART:20270129T090000Z"],
    ["DTSTART:20270115T090000Z", "RRULE:FREQ=DAILY"],
    ["DTSTART;TZID=America/New_York:20270115T090000"],
    ["SUMMARY:Sans date"],
  );
  assert.deepEqual(events.map((event) => event.label), ["", "Foin, pailleet grain"]);
  assert.notEqual(events[0].key, events[1].key);
  assert.equal(unreadable, 3);
});

test("an incomplete answer of the calendar server is refused", () => {
  const response = (content: string): string => `<d:response><d:href>/a.ics</d:href>${content}</d:response>`;
  const answer = (content: string): string => `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${content}</d:multistatus>`;
  const data = "<cal:calendar-data>SUMMARY:Foin &amp; paille&#13;\nEND:VEVENT</cal:calendar-data>";
  assert.deepEqual(readCalendarData(answer(response(data))), ["SUMMARY:Foin & paille\r\nEND:VEVENT"]);
  assert.deepEqual(readCalendarData(answer("")), []);
  assert.throws(() => readCalendarData(answer(response(data) + response(""))));
  assert.throws(() => readCalendarData(answer(response(data)).slice(0, -5)));
  assert.throws(() => readCalendarData("<html>Maintenance</html>"));
});

test("the required adults follow the children the farm does not hold", () => {
  const ride = { childrenPerAdult: 1, guidedChildren: 1 };
  assert.deepEqual([0, 1, 2, 3, 4].map((children) => getMinimumAdults(children, ride)), [0, 0, 1, 2, 3]);
  assert.deepEqual([1, 2, 3, 5].map((children) => getMinimumAdults(children, { childrenPerAdult: 2, guidedChildren: 0 })), [1, 1, 2, 3]);
  assert.equal(getMinimumAdults(9, { childrenPerAdult: null, guidedChildren: 0 }), 0);
  assert.equal(describeAdultRule(ride), "La ferme s'occupe de 1 enfant. Il faut 1 adulte pour chaque autre enfant.");
  assert.equal(describeAdultRule({ childrenPerAdult: 3, guidedChildren: 1 }), "La ferme s'occupe de 1 enfant. Il faut 1 adulte pour 3 autres enfants.");
  assert.equal(describeAdultRule({ childrenPerAdult: null, guidedChildren: 1 }), "");
});
