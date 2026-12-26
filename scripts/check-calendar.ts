import { randomUUID } from "node:crypto";
import { createCalendarClient } from "../lib/farm-calendar/caldav.ts";
import type { CalendarClient } from "../lib/farm-calendar/caldav.ts";
import { logger } from "../lib/logger.ts";

/**
 * Add a test event to the farm's calendar, then remove it.
 *
 * Return :
 * Nothing, or an error when the calendar refuses (Promise<void>)
 */
async function checkCalendar(): Promise<void> {
  const client: CalendarClient | null = createCalendarClient(process.env);
  if (!client) throw new Error("CALDAV_URL, CALDAV_USER and CALDAV_PASSWORD are not set");
  const id: string = randomUUID();
  const format = (date: Date): string => date.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const now = new Date();
  await client.put(`${id}.ics`, [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Ferme Les Biolles//Reservation//FR", "BEGIN:VEVENT", `UID:${id}`,
    `DTSTAMP:${format(now)}`, `DTSTART:${format(now)}`, `DTEND:${format(new Date(now.getTime() + 1_800_000))}`,
    "SUMMARY:Test du site de réservation", "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n"));
  await client.remove(`${id}.ics`);
}

try {
  await checkCalendar();
  logger.info("The calendar accepts events");
} catch (error) {
  logger.error("Calendar check failed", { error });
  process.exitCode = 1;
}
