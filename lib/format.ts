import { toFarmTime } from "./booking/time.ts";

/**
 * Write an amount in Swiss francs.
 *
 * Args :
 * cents (number): amount in centimes.
 *
 * Return :
 * The amount, such as "80 CHF" or "82.50 CHF" (string)
 */
export function formatPrice(cents: number): string {
  return `${cents % 100 === 0 ? cents / 100 : (cents / 100).toFixed(2)} CHF`;
}

/**
 * Write a time of day.
 *
 * Args :
 * minute (number): minutes since midnight.
 *
 * Return :
 * The time, such as "13h30" (string)
 */
export function formatTime(minute: number): string {
  return `${Math.floor(minute / 60)}h${String(minute % 60).padStart(2, "0")}`;
}

/**
 * Write a time of day for a time field.
 *
 * Args :
 * minute (number): minutes since midnight.
 *
 * Return :
 * The time, such as "09:30" (string)
 */
export function formatTimeInput(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

/**
 * Write a count with its noun.
 *
 * Args :
 * count (number): number of things.
 * noun (string): singular noun that takes an "s" in the plural.
 *
 * Return :
 * The text, such as "1 adulte" or "2 adultes" (string)
 */
export function formatCount(count: number, noun: string): string {
  return `${count} ${noun}${count > 1 ? "s" : ""}`;
}

/**
 * Write a duration, in the format also used by page addresses.
 *
 * Args :
 * minutes (number): length in minutes.
 *
 * Return :
 * The duration, such as "2h", "1h30" or "45min" (string)
 */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}min`;
  const rest: number = minutes % 60;
  return `${Math.floor(minutes / 60)}h${rest === 0 ? "" : String(rest).padStart(2, "0")}`;
}

/**
 * Read a duration from a page address.
 *
 * Args :
 * text (string): duration such as "1h30".
 *
 * Return :
 * The length in minutes, or null when the text is not in the expected format (number | null)
 */
export function parseDuration(text: string): number | null {
  const match: RegExpMatchArray | null = text.match(/^(?:(\d{1,2})h([0-5]\d)?|(\d{1,2})min)$/);
  if (!match) return null;
  const minutes: number = match[3] ? Number(match[3]) : Number(match[1]) * 60 + Number(match[2] ?? 0);
  // Accept one spelling only, so each duration has a single address
  return formatDuration(minutes) === text ? minutes : null;
}

/**
 * Write a date in French.
 *
 * Args :
 * date (string): date as "YYYY-MM-DD".
 *
 * Return :
 * The date, such as "vendredi 15 janvier 2027" (string)
 */
export function formatDate(date: string): string {
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric",
  }).format(new Date(`${date}T00:00:00Z`));
}

/**
 * Write a date in digits.
 *
 * Args :
 * date (string): date as "YYYY-MM-DD".
 *
 * Return :
 * The date, such as "15.01.2027" (string)
 */
export function formatShortDate(date: string): string {
  return date.split("-").reverse().join(".");
}

/**
 * Write an instant in the farm's local time.
 *
 * Args :
 * instant (Date): instant to write.
 *
 * Return :
 * The text, such as "vendredi 15 janvier 2027 à 10h05" (string)
 */
export function formatInstant(instant: Date): string {
  const { date, minute } = toFarmTime(instant);
  return `${formatDate(date)} à ${formatTime(minute)}`;
}
