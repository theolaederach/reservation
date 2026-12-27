export const FARM_TIME_ZONE = "Europe/Zurich";

/**
 * Check that a text is a real calendar date.
 *
 * Args :
 * date (string): text to check.
 *
 * Return :
 * True for a valid "YYYY-MM-DD" date (boolean)
 */
export function isValidDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed: Date = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date);
}

/**
 * Get the ISO weekday of a date.
 *
 * Args :
 * date (string): date as "YYYY-MM-DD".
 *
 * Return :
 * 1 for Monday up to 7 for Sunday (number)
 */
export function isoWeekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
}

/**
 * Get today's date at the farm.
 *
 * Args :
 * now (Date): current instant.
 *
 * Return :
 * The local date as "YYYY-MM-DD" (string)
 */
export function farmToday(now: Date): string {
  // The Swedish locale writes dates as YYYY-MM-DD
  return new Intl.DateTimeFormat("sv-SE", { timeZone: FARM_TIME_ZONE }).format(now);
}

/**
 * List every date of a month.
 *
 * Args :
 * month (string): month as "YYYY-MM".
 *
 * Return :
 * The dates as "YYYY-MM-DD" (string[])
 */
export function datesOfMonth(month: string): string[] {
  const [year, monthNumber] = month.split("-").map(Number);
  // Day 0 of the next month is the last day of this one
  const count: number = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return Array.from({ length: count }, (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`);
}

/**
 * Move a month forward or backward.
 *
 * Args :
 * month (string): month as "YYYY-MM".
 * offset (number): months to add, negative to go back.
 *
 * Return :
 * The resulting month as "YYYY-MM" (string)
 */
export function addMonths(month: string, offset: number): string {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(Date.UTC(year, monthNumber - 1 + offset, 1)).toISOString().slice(0, 7);
}

/**
 * Move a date forward or backward.
 *
 * Args :
 * date (string): date as "YYYY-MM-DD".
 * offset (number): days to add, negative to go back.
 *
 * Return :
 * The resulting date as "YYYY-MM-DD" (string)
 */
export function addDays(date: string, offset: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
}

export type FarmTime = { date: string; minute: number };

/**
 * Convert an exact instant to farm local time, daylight saving time included.
 *
 * Args :
 * instant (Date): instant to convert.
 *
 * Return :
 * The local date and the minutes since local midnight (FarmTime)
 */
export function toFarmTime(instant: Date): FarmTime {
  // Shift the instant, so its UTC fields show the farm's local time
  const local = new Date(instant.getTime() + offsetAt(instant.getTime()));
  return { date: local.toISOString().slice(0, 10), minute: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

/**
 * Convert farm local time to an exact instant, daylight saving time included.
 *
 * Args :
 * date (string): local date as "YYYY-MM-DD".
 * minute (number): minutes since local midnight.
 *
 * Return :
 * The matching instant (Date)
 */
export function toInstant(date: string, minute: number): Date {
  // Read the local time as if it were UTC, then subtract the farm's offset
  const asUtc: number = Date.parse(`${date}T00:00:00Z`) + minute * 60_000;
  const firstGuess: number = asUtc - offsetAt(asUtc);
  // The offset may differ around a clock change, so read it again at the guess
  return new Date(asUtc - offsetAt(firstGuess));
}

/**
 * Get the farm's offset from UTC at an instant.
 *
 * Args :
 * timestamp (number): instant in milliseconds.
 *
 * Return :
 * The offset in milliseconds (number)
 */
function offsetAt(timestamp: number): number {
  const parts: Intl.DateTimeFormatPart[] = new Intl.DateTimeFormat("en-GB", {
    timeZone: FARM_TIME_ZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(timestamp);
  const read = (type: string): number => Number(parts.find((part) => part.type === type)?.value);
  const local: number = Date.UTC(read("year"), read("month") - 1, read("day"), read("hour"), read("minute"), read("second"));
  return local - Math.floor(timestamp / 1000) * 1000;
}
