import { randomUUID } from "node:crypto";
import { addDays, farmToday, toInstant } from "../lib/booking/time.ts";
import { createCalendarClient } from "../lib/farm-calendar/caldav.ts";
import type { CalendarClient } from "../lib/farm-calendar/caldav.ts";
import { parseEvents } from "../lib/farm-calendar/parse.ts";
import type { DayPeriod } from "../lib/farm-calendar/parse.ts";
import { logger } from "../lib/logger.ts";

/**
 * Add test events to the farm's calendar, read them, then remove them.
 *
 * Return :
 * Nothing, or an error when the calendar refuses or changes them (Promise<void>)
 */
async function checkCalendar(): Promise<void> {
  const client: CalendarClient | null = createCalendarClient(process.env);
  if (!client) throw new Error("CALDAV_URL, CALDAV_USER and CALDAV_PASSWORD are not set");
  const format = (date: Date): string => date.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const tomorrow: string = addDays(farmToday(new Date()), 1);
  const dayAfter: string = addDays(tomorrow, 1);
  const compact = (date: string): string => date.replaceAll("-", "");

  const tests: { times: string[]; expected: DayPeriod[] }[] = [
    {
      times: [
        `DTSTART;TZID=Europe/Zurich:${compact(tomorrow)}T120000`, `DTEND;TZID=Europe/Zurich:${compact(tomorrow)}T123000`,
        "RRULE:FREQ=DAILY;COUNT=2",
      ],
      expected: [tomorrow, dayAfter].map((date) => ({ date, startMinute: 720, endMinute: 750 })),
    },
    {
      times: [`DTSTART;VALUE=DATE:${compact(tomorrow)}`, `DTEND;VALUE=DATE:${compact(dayAfter)}`],
      expected: [{ date: tomorrow, startMinute: null, endMinute: null }],
    },
  ];
  for (const { times, expected } of tests) {
    const name: string = `ferme-test-${randomUUID()}`;
    // The site ignores this identifier, so the test never blocks a slot
    const uid: string = `${name}@fermelesbiolles.ch`;
    try {
      await client.put(`${name}.ics`, [
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Ferme Les Biolles//Reservation//FR", "BEGIN:VEVENT", `UID:${uid}`,
        `DTSTAMP:${format(new Date())}`, ...times, "SUMMARY:Test du site de réservation", "END:VEVENT", "END:VCALENDAR", "",
      ].join("\r\n"));
      const files: string[] = await client.list(toInstant(tomorrow, 0), toInstant(addDays(dayAfter, 1), 0));
      const found: DayPeriod[] = parseEvents(files, tomorrow, dayAfter).events
        .filter((event) => event.uid === uid)
        .flatMap((event) => event.days)
        .sort((a, b) => a.date.localeCompare(b.date));
      if (JSON.stringify(found) !== JSON.stringify(expected)) {
        throw new Error(`The calendar gave back other times: ${JSON.stringify(found)}`);
      }
    } finally {
      await client.remove(`${name}.ics`);
    }
  }
}

try {
  await checkCalendar();
  logger.info("The calendar accepts events and gives them back");
} catch (error) {
  logger.error("Calendar check failed", { error });
  process.exitCode = 1;
}
