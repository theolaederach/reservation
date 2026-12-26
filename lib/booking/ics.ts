import { FARM } from "../farm.ts";
import type { Reservation } from "./reservations.ts";
import { toInstant } from "./time.ts";

type EventTexts = { title: string; location: string; description: string };

/**
 * Write an instant in the iCalendar format.
 *
 * Args :
 * instant (Date): instant to write.
 *
 * Return :
 * The UTC time, such as "20270115T090000Z" (string)
 */
function formatInstant(instant: Date): string {
  return instant.toISOString().replace(/[-:]|\.\d{3}/g, "");
}

/**
 * Split a line longer than 75 bytes, as the iCalendar format requires.
 *
 * Args :
 * line (string): complete line.
 *
 * Return :
 * The line, with continuation lines when needed (string)
 */
function foldLine(line: string): string {
  let result: string = "";
  let size: number = 0;
  // Iterating on characters never cuts an accent in two
  for (const character of line) {
    const bytes: number = Buffer.byteLength(character);
    if (size + bytes > 74) {
      result += "\r\n ";
      size = 1;
    }
    result += character;
    size += bytes;
  }
  return result;
}

/**
 * Give the texts shown in the calendar event of a reservation.
 *
 * Args :
 * reservation (Reservation): confirmed reservation.
 *
 * Return :
 * The title, the location and the description (EventTexts)
 */
function getEventTexts(reservation: Reservation): EventTexts {
  return {
    title: `${reservation.title} - ${FARM.name}`,
    location: `${FARM.name}, ${FARM.street}, ${FARM.city}`,
    description: `Contact : ${FARM.phone}, ${FARM.email}`,
  };
}

/**
 * Create the link that opens Google Calendar with the event already filled in.
 *
 * Args :
 * reservation (Reservation): confirmed reservation.
 *
 * Return :
 * The Google Calendar address (string)
 */
export function buildGoogleCalendarUrl(reservation: Reservation): string {
  const texts: EventTexts = getEventTexts(reservation);
  const start: string = formatInstant(toInstant(reservation.date, reservation.startMinute));
  const end: string = formatInstant(toInstant(reservation.date, reservation.endMinute));
  // URLSearchParams encodes accents, spaces and special characters
  const query: URLSearchParams = new URLSearchParams({
    action: "TEMPLATE",
    text: texts.title,
    dates: `${start}/${end}`,
    location: texts.location,
    details: texts.description,
  });
  return `https://calendar.google.com/calendar/render?${query}`;
}

/**
 * Create the calendar file of a reservation.
 *
 * Args :
 * reservation (Reservation): confirmed reservation.
 * now (Date): current instant.
 *
 * Return :
 * The content of the .ics file (string)
 */
export function buildIcs(reservation: Reservation, now: Date = new Date()): string {
  const texts: EventTexts = getEventTexts(reservation);
  const escape = (text: string): string => text.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Ferme Les Biolles//Reservation//FR",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${reservation.publicId}@fermelesbiolles.ch`,
    `DTSTAMP:${formatInstant(now)}`,
    // A higher number lets calendars replace the event after a move
    `SEQUENCE:${reservation.calendarSequence}`,
    `DTSTART:${formatInstant(toInstant(reservation.date, reservation.startMinute))}`,
    `DTEND:${formatInstant(toInstant(reservation.date, reservation.endMinute))}`,
    `SUMMARY:${escape(texts.title)}`,
    `LOCATION:${escape(texts.location)}`,
    `DESCRIPTION:${escape(texts.description)}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].map(foldLine).join("\r\n");
}
