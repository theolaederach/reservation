/**
 * Build a complete address of this site.
 *
 * Args :
 * path (string): path that starts with a slash.
 *
 * Return :
 * The complete address (string)
 */
export function appUrl(path: string): string {
  const base: string | undefined = process.env.APP_URL;
  // A wrong guess would send paying customers to the wrong site
  if (!base) throw new Error("APP_URL is not set");
  return new URL(path, base).toString();
}
