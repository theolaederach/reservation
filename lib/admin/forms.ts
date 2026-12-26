export type ActionResult = { isOk: boolean; message: string };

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
  const text: string = readText(form, name);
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
  const match: RegExpMatchArray | null = readText(form, name).match(/^([01]\d|2[0-3]):([0-5]\d)$/);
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
  const text: string = readText(form, name).replace(",", ".");
  return /^\d{1,6}(\.\d{1,2})?$/.test(text) ? Math.round(Number(text) * 100) : NaN;
}
