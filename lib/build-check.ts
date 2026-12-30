import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

/**
 * Tell whether a file exists and has content.
 *
 * Args :
 * file (string): full path.
 *
 * Return :
 * False when the file is missing or empty (boolean)
 */
function hasContent(file: string): boolean {
  return existsSync(file) && statSync(file).size > 0;
}

/**
 * Find the files that the pages need and that the build did not write.
 *
 * Next.js hides such a gap until someone opens the page: it then sends an empty answer.
 *
 * Args :
 * directory (string): full path of the build, usually ".next".
 *
 * Return :
 * The missing or empty files, relative to the build (string[])
 */
export function findMissingBuildFiles(directory: string): string[] {
  const list: string = path.join("server", "app-paths-manifest.json");
  if (!hasContent(path.join(directory, list))) return [list];
  const routes: Record<string, string> = JSON.parse(readFileSync(path.join(directory, list), "utf8"));
  const missing: Set<string> = new Set();
  for (const file of Object.values(routes)) {
    const entry: string = path.join("server", file);
    if (!hasContent(path.join(directory, entry))) {
      missing.add(entry);
      continue;
    }
    const needed: string[] = [...readFileSync(path.join(directory, entry), "utf8").matchAll(/\bR\.c\("([^"]+)"\)/g)].map((match) => match[1]);
    // Lists the browser components of the page
    if (entry.endsWith("page.js")) needed.push(entry.replace(/\.js$/, "_client-reference-manifest.js"));
    for (const name of needed) if (!hasContent(path.join(directory, name))) missing.add(name);
  }
  return [...missing].sort();
}
