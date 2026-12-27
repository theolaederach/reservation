import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { checkCv, readCvExtension } from "./validation.ts";
import type { CvExtension } from "./validation.ts";

export type StoredCv = { filename: string; originalName: string };

/** Refusal whose message can be shown to the candidate as it is. */
export class CvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CvError";
  }
}

// First bytes of each type. A DOCX is a ZIP archive
const SIGNATURES: Record<CvExtension, Buffer> = {
  pdf: Buffer.from("%PDF-"), docx: Buffer.from("PK"), doc: Buffer.from([0xd0, 0xcf, 0x11, 0xe0]),
};

/**
 * Get the private folder of the CVs.
 *
 * Args :
 * env (object): environment variables.
 *
 * Return :
 * The full path, or an error when it is not configured (string)
 */
export function getCvDirectory(env: Record<string, string | undefined>): string {
  // Without a chosen folder, a new version of the site could erase the files
  if (!env.STAGES_CV_DIR) throw new Error("STAGES_CV_DIR is not set");
  return path.resolve(/* turbopackIgnore: true */ env.STAGES_CV_DIR);
}

/**
 * Check a CV, then write it under a random name.
 *
 * Args :
 * directory (string): private folder.
 * file (File): file sent by the candidate.
 *
 * Return :
 * The names to store in the database, or a CvError when the file is refused (Promise<StoredCv>)
 */
export async function saveCv(directory: string, file: File): Promise<StoredCv> {
  const problem: string | null = checkCv(file);
  const extension: CvExtension | null = readCvExtension(file.name);
  if (problem || !extension) throw new CvError(problem ?? "Ce fichier n'est pas accepté.");
  const content: Buffer = Buffer.from(await file.arrayBuffer());
  const signature: Buffer = SIGNATURES[extension];
  if (!content.subarray(0, signature.length).equals(signature)) {
    throw new CvError(`Ce fichier n'est pas un vrai ${extension.toUpperCase()}. Enregistrez-le à nouveau, puis réessayez.`);
  }
  const filename: string = `cv-${randomUUID()}.${extension}`;
  // Only the account that runs the site can read the files
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(path.join(/* turbopackIgnore: true */ directory, filename), content, { flag: "wx", mode: 0o600 });
  // Keep the end of a long name, which holds the extension
  const originalName: string = [...file.name.replace(/\p{Cc}/gu, "")].slice(-255).join("");
  return { filename, originalName };
}

/**
 * Read a stored CV.
 *
 * Args :
 * directory (string): private folder.
 * filename (string): name from the database.
 *
 * Return :
 * The content, or null when the file is missing (Promise<Buffer | null>)
 */
export async function readCv(directory: string, filename: string): Promise<Buffer | null> {
  try {
    // The base name alone cannot leave the folder
    return await readFile(path.join(/* turbopackIgnore: true */ directory, path.basename(filename)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

/**
 * Delete a stored CV.
 *
 * Args :
 * directory (string): private folder.
 * filename (string): name of the file.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function deleteCv(directory: string, filename: string): Promise<void> {
  await unlink(path.join(/* turbopackIgnore: true */ directory, path.basename(filename)));
}
