/**
 * Read a password field exactly as it was typed, spaces included.
 *
 * Args :
 * form (FormData): submitted form.
 * name (string): name of the field.
 *
 * Return :
 * The password, empty when missing (string)
 */
export function readPassword(form: FormData, name: string): string {
  const value: FormDataEntryValue | null = form.get(name);
  return typeof value === "string" ? value : "";
}
