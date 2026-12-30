import type { Rate } from "../booking/pricing.ts";
import type { Interval } from "../booking/slots.ts";

export type ActionResult = { isOk: boolean; message: string };

/** Refusal whose message can be shown to the admin as it is. */
export class AdminError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AdminError";
  }
}

/**
 * Read a text field.
 *
 * Args :
 * form (FormData): submitted form.
 * name (string): name of the field.
 *
 * Return :
 * The trimmed text, empty when missing (string)
 */
export function readText(form: FormData, name: string): string {
  const value: FormDataEntryValue | null = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Read a whole number, zero or more.
 *
 * Args :
 * form (FormData): submitted form.
 * name (string): name of the field.
 *
 * Return :
 * The number, NaN when it is not valid (number)
 */
export function readCount(form: FormData, name: string): number {
  return parseCount(readText(form, name));
}

/**
 * Convert a text to a whole number, zero or more.
 *
 * Args :
 * text (string): text to convert.
 *
 * Return :
 * The number, NaN when it is not valid (number)
 */
function parseCount(text: string): number {
  return /^\d{1,6}$/.test(text) ? Number(text) : NaN;
}

/**
 * Read a time field.
 *
 * Args :
 * form (FormData): submitted form.
 * name (string): name of the field.
 *
 * Return :
 * The minutes since midnight, NaN when it is not valid (number)
 */
export function readTime(form: FormData, name: string): number {
  return parseTime(readText(form, name));
}

/**
 * Convert a time field to minutes.
 *
 * Args :
 * text (string): time as "HH:MM".
 *
 * Return :
 * The minutes since midnight, NaN when it is not valid (number)
 */
function parseTime(text: string): number {
  const match: RegExpMatchArray | null = text.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
}

/**
 * Read an amount in francs.
 *
 * Args :
 * form (FormData): submitted form.
 * name (string): name of the field.
 *
 * Return :
 * The amount in centimes, NaN when it is not valid (number)
 */
export function readAmount(form: FormData, name: string): number {
  return parseAmount(readText(form, name));
}

/**
 * Read a discount or an extra in francs.
 *
 * Args :
 * text (string): amount such as "40" or "-120.50".
 *
 * Return :
 * The amount in centimes, NaN when it is not valid (number)
 */
export function parseSignedAmount(text: string): number {
  const value: string = text.trim().replace("−", "-");
  return value.startsWith("-") ? -parseAmount(value.slice(1).trim()) : parseAmount(value);
}

/**
 * Convert an amount in francs to centimes.
 *
 * Args :
 * text (string): amount such as "80" or "82.50".
 *
 * Return :
 * The amount in centimes, NaN when it is not valid (number)
 */
function parseAmount(text: string): number {
  const value: string = text.replace(",", ".");
  return /^\d{1,6}(\.\d{1,2})?$/.test(value) ? Math.round(Number(value) * 100) : NaN;
}

/**
 * Read a text field with a maximum length.
 *
 * Args :
 * form (FormData): submitted form.
 * name (string): name of the field.
 * label (string): name shown in the error.
 * maxLength (number): longest accepted text.
 * isRequired (boolean): true to refuse an empty text.
 *
 * Return :
 * The text with simple line breaks (string)
 */
export function readLimitedText(
  form: FormData, name: string, label: string, maxLength: number, isRequired: boolean = true,
): string {
  // Browsers send line breaks as CRLF, which would count twice
  const text: string = readText(form, name).replace(/\r\n?/g, "\n");
  if (isRequired && !text) throw new AdminError(`Remplissez le champ « ${label} ».`);
  if (text.length > maxLength) throw new AdminError(`Le champ « ${label} » dépasse ${maxLength} caractères.`);
  return text;
}

/**
 * Read a whole number that must stay between two limits.
 *
 * Args :
 * form (FormData): submitted form.
 * name (string): name of the field.
 * label (string): name shown in the error.
 * limits ([number, number]): lowest and highest accepted values.
 *
 * Return :
 * The number (number)
 */
export function readLimitedCount(form: FormData, name: string, label: string, limits: [number, number]): number {
  const count: number = readCount(form, name);
  if (!(count >= limits[0] && count <= limits[1])) {
    throw new AdminError(`« ${label} » doit être un nombre entier de ${limits[0]} à ${limits[1]}.`);
  }
  return count;
}

/**
 * Read every value of a field repeated on several lines.
 *
 * Args :
 * form (FormData): submitted form.
 * name (string): name of the field.
 *
 * Return :
 * The trimmed texts, in page order (string[])
 */
function readColumn(form: FormData, name: string): string[] {
  return form.getAll(name).map((value) => (typeof value === "string" ? value.trim() : ""));
}

/**
 * Read the opening hours of a week.
 *
 * Args :
 * form (FormData): form that contains the week fields.
 *
 * Return :
 * The periods of each day, Monday first (Interval[][])
 */
export function readWeek(form: FormData): Interval[][] {
  return Array.from({ length: 7 }, (_, index) => {
    const ends: string[] = readColumn(form, `end${index + 1}`);
    return readColumn(form, `start${index + 1}`).flatMap((start, line) => {
      const end: string = ends[line] ?? "";
      if (!start && !end) return [];
      return [{ start: parseTime(start), end: parseTime(end) }];
    });
  });
}

/**
 * Read the lines of the rate editor. Their values are checked by validateRates.
 *
 * Args :
 * form (FormData): submitted form.
 * isPackage (boolean): true when included people and supplements are used.
 *
 * Return :
 * The rates, with NaN for each number that is not valid (Rate[])
 */
export function readRates(form: FormData, isPackage: boolean): Rate[] {
  const column = (name: string): string[] => readColumn(form, name);
  const [minPeople, maxPeople, durations, prices, notices, maxOptions] =
    ["minPeople", "maxPeople", "duration", "price", "notice", "maxOptions"].map(column);
  const [maxChildren, includedChildren, includedAdults, extraChild, extraAdult] =
    ["maxChildren", "includedChildren", "includedAdults", "extraChild", "extraAdult"].map(column);
  // Browsers leave out unticked boxes, so each ticked one gives the key of its line
  const defaultKeys: string[] = column("isDefault");
  return column("rateKey").map((key, line) => ({
    durationMinutes: parseCount(durations[line] ?? ""),
    minPeople: parseCount(minPeople[line] ?? ""),
    maxPeople: parseCount(maxPeople[line] ?? ""),
    maxChildren: isPackage && maxChildren[line] ? parseCount(maxChildren[line]) : null,
    baseCents: parseAmount(prices[line] ?? ""),
    minimumCents: 0,
    includedChildren: isPackage ? parseCount(includedChildren[line] ?? "") : 0,
    includedAdults: isPackage ? parseCount(includedAdults[line] ?? "") : 0,
    extraChildCents: isPackage ? parseAmount(extraChild[line] ?? "") : 0,
    extraAdultCents: isPackage ? parseAmount(extraAdult[line] ?? "") : 0,
    isDefault: defaultKeys.includes(key),
    ...(maxOptions[line] && { maxOptions: parseCount(maxOptions[line]) }),
    notice: notices[line] || null,
  }));
}
