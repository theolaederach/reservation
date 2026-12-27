import { hashToken } from "../auth/tokens.ts";
import { addDays, isValidDate, toFarmTime, toInstant } from "../booking/time.ts";
import type { FarmTime } from "../booking/time.ts";
import { logger } from "../logger.ts";

const DAY_MS = 86_400_000;
const LABEL_LENGTH = 120;

// Without times, the event lasts the whole day
export type DayPeriod = { date: string; startMinute: number | null; endMinute: number | null };
export type OnlineEvent = { uid: string; key: string; label: string; days: DayPeriod[] };
export type ParsedEvents = { events: OnlineEvent[]; unreadable: number };

type Property = { parameters: string; value: string };
type Properties = Map<string, Property>;
type Moment = { isWholeDay: true; date: string } | { isWholeDay: false; instant: Date };

/**
 * Decode the special characters of an XML text.
 *
 * Args :
 * text (string): encoded text.
 *
 * Return :
 * The decoded text (string)
 */
function decodeXml(text: string): string {
  const cdata: RegExpMatchArray | null = text.match(/^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/);
  if (cdata) return cdata[1];
  const names: Record<string, string> = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };
  return text.replace(/&(?:#x([\da-f]+)|#(\d+)|(lt|gt|quot|apos|amp));/gi, (_, hex, decimal, name) =>
    name ? names[name.toLowerCase()] : String.fromCodePoint(hex ? parseInt(hex, 16) : Number(decimal)));
}

/**
 * Extract the iCalendar files from the answer of a CalDAV server.
 *
 * Args :
 * xml (string): body of the answer.
 *
 * Return :
 * The files, an incomplete answer throws an error (string[])
 */
export function readCalendarData(xml: string): string[] {
  // An empty calendar has this element too, so its absence is always a problem
  const isComplete: boolean = /<(?:[\w-]+:)?multistatus\b[^>]*(?:\/>|>[\s\S]*<\/(?:[\w-]+:)?multistatus>)\s*$/.test(xml);
  if (!isComplete) throw new Error("The calendar server sent an incomplete answer");
  const files: string[] = [...xml.matchAll(/<(?:[\w-]+:)?calendar-data\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?calendar-data>/g)]
    .map((match) => decodeXml(match[1]));
  const responses: number = [...xml.matchAll(/<(?:[\w-]+:)?response[\s>]/g)].length;
  if (files.length !== responses) throw new Error("The calendar server left out some events");
  return files;
}

/**
 * Read the properties of each event of an iCalendar file.
 *
 * Args :
 * ics (string): content of the file.
 *
 * Return :
 * The properties by name, for each event (Properties[])
 */
function readEvents(ics: string): Properties[] {
  const events: Properties[] = [];
  // Open components, because an alarm inside an event has its own properties
  const path: string[] = [];
  for (const line of ics.replace(/\r?\n[ \t]/g, "").split(/\r?\n/)) {
    // A quoted parameter may contain a colon
    const match: RegExpMatchArray | null = line.match(/^([\w-]+)((?:;[\w-]+=(?:"[^"]*"|[^";:])*)*):(.*)$/);
    if (!match) continue;
    const name: string = match[1].toUpperCase();
    if (name === "BEGIN") {
      path.push(match[3].trim().toUpperCase());
      if (path.at(-1) === "VEVENT") events.push(new Map());
    } else if (name === "END") {
      path.pop();
    } else if (path.at(-1) === "VEVENT") {
      events.at(-1)?.set(name, { parameters: match[2], value: match[3].trim() });
    }
  }
  return events;
}

/**
 * Read a date or an instant.
 *
 * Args :
 * property (Property): start or end of an event.
 *
 * Return :
 * The date or the instant, an unknown format throws an error (Moment)
 */
function readMoment({ parameters, value }: Property): Moment {
  const match: RegExpMatchArray | null = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z?))?$/);
  if (!match) throw new Error("Unknown date format");
  const date: string = `${match[1]}-${match[2]}-${match[3]}`;
  if (!isValidDate(date)) throw new Error("Invalid date");
  if (match[4] === undefined) return { isWholeDay: true, date };
  const [hours, minutes, seconds] = match.slice(4, 7).map(Number);
  if (hours > 23 || minutes > 59 || seconds > 60) throw new Error("Invalid time");
  if (match[7]) return { isWholeDay: false, instant: new Date(`${date}T${match[4]}:${match[5]}:00Z`) };
  // The server converts times to UTC. Without a zone, the time is the farm's.
  const zone: string | undefined = parameters.match(/;TZID="?([^";]+)/i)?.[1];
  if (zone && !zone.endsWith("Europe/Zurich")) throw new Error("Unsupported time zone");
  return { isWholeDay: false, instant: toInstant(date, hours * 60 + minutes) };
}

/**
 * Read a duration, such as "PT1H30M" or "P2D".
 *
 * Args :
 * value (string): duration in the iCalendar format.
 *
 * Return :
 * The duration in milliseconds (number)
 */
function readDuration(value: string): number {
  const match: RegExpMatchArray | null = value.match(/^\+?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!match) throw new Error("Unknown duration format");
  const [weeks, days, hours, minutes, seconds] = match.slice(1).map((part) => Number(part ?? 0));
  return (weeks * 7 + days) * DAY_MS + ((hours * 60 + minutes) * 60 + seconds) * 1000;
}

/**
 * Split an event into one period per day.
 *
 * Args :
 * event (Properties): properties of the event.
 * from (string): first useful date.
 * to (string): last useful date.
 *
 * Return :
 * The periods between both dates (DayPeriod[])
 */
function splitDays(event: Properties, from: string, to: string): DayPeriod[] {
  const startProperty: Property | undefined = event.get("DTSTART");
  if (!startProperty) throw new Error("The event has no start");
  const start: Moment = readMoment(startProperty);
  const endProperty: Property | undefined = event.get("DTEND");
  const end: Moment | null = endProperty ? readMoment(endProperty) : null;
  const duration: number = readDuration(event.get("DURATION")?.value ?? "PT0S");
  if (end && end.isWholeDay !== start.isWholeDay) throw new Error("The start and the end have different formats");

  let first: FarmTime;
  let last: FarmTime;
  if (start.isWholeDay) {
    // The end date is excluded, but some applications repeat the start for a single day
    const dayAfter: string = end?.isWholeDay ? end.date : addDays(start.date, Math.round(duration / DAY_MS));
    first = { date: start.date, minute: 0 };
    last = { date: dayAfter > start.date ? addDays(dayAfter, -1) : start.date, minute: 1440 };
  } else {
    const endInstant: Date = end && !end.isWholeDay ? end.instant : new Date(start.instant.getTime() + duration);
    first = toFarmTime(start.instant);
    last = toFarmTime(endInstant);
  }

  const days: DayPeriod[] = [];
  for (let date: string = first.date > from ? first.date : from; date <= last.date && date <= to; date = addDays(date, 1)) {
    const startMinute: number = date === first.date ? first.minute : 0;
    const endMinute: number = date === last.date ? last.minute : 1440;
    if (start.isWholeDay) days.push({ date, startMinute: null, endMinute: null });
    else if (startMinute < endMinute) days.push({ date, startMinute, endMinute });
  }
  return days;
}

/**
 * Read the title of an event.
 *
 * Args :
 * value (string): title in the iCalendar format.
 *
 * Return :
 * The title on one line, shortened if needed (string)
 */
function readLabel(value: string): string {
  const text: string = value.replace(/\\([nN,;\\])/g, (_, character) => (/n/i.test(character) ? " " : character)).trim();
  // Iterating on characters never cuts an emoji in two
  return [...text].slice(0, LABEL_LENGTH).join("");
}

/**
 * Read the events of iCalendar files. Repeated events must already be expanded by the server.
 *
 * Args :
 * files (string[]): content of the files.
 * from (string): first useful date.
 * to (string): last useful date.
 *
 * Return :
 * The events that take place, and the number of unreadable ones (ParsedEvents)
 */
export function parseEvents(files: string[], from: string, to: string): ParsedEvents {
  const result: ParsedEvents = { events: [], unreadable: 0 };
  for (const properties of files.flatMap(readEvents)) {
    try {
      if (properties.get("STATUS")?.value.toUpperCase() === "CANCELLED") continue;
      const uid: string = properties.get("UID")?.value ?? "";
      if (!uid) throw new Error("The event has no identifier");
      if (properties.has("RRULE") || properties.has("RDATE")) throw new Error("The server did not expand a repeated event");
      result.events.push({
        uid,
        // Each repetition has its own key
        key: hashToken(`${uid}|${properties.get("RECURRENCE-ID")?.value ?? ""}`),
        label: readLabel(properties.get("SUMMARY")?.value ?? ""),
        days: splitDays(properties, from, to),
      });
    } catch (error) {
      result.unreadable += 1;
      logger.error("Calendar event could not be read", { error });
    }
  }
  return result;
}
