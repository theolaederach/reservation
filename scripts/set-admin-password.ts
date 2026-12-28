import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { readMainAdminEmail, setMainAdminPassword } from "../lib/auth/admin-accounts.ts";
import { createPool } from "../lib/db/pool.ts";
import { logger } from "../lib/logger.ts";

// Typed characters go nowhere, so the password never shows on screen
const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
const input = createInterface({ input: process.stdin, output: silent, terminal: Boolean(process.stdin.isTTY) });
const lines = input[Symbol.asyncIterator]();

/**
 * Ask for a line without showing it.
 *
 * Args :
 * label (string): text shown before the input.
 *
 * Return :
 * The typed line (Promise<string>)
 */
async function ask(label: string): Promise<string> {
  process.stdout.write(label);
  const line = await lines.next();
  process.stdout.write("\n");
  return line.done ? "" : line.value;
}

const url: string | undefined = process.env.DATABASE_URL;
const pool = url ? createPool(url) : null;
try {
  if (!pool) throw new Error("DATABASE_URL is not set");
  const email: string | null = readMainAdminEmail();
  if (!email) throw new Error("ADMIN_EMAIL is missing or is not a valid address");
  process.stdout.write(`Main admin account: ${email}\n`);
  const password: string = await ask("New admin password (12 characters or more): ");
  if (password !== (await ask("Same password again: "))) throw new Error("The two passwords are different");
  await setMainAdminPassword(pool, password);
  logger.info("Admin password saved, open sessions of this account are closed");
} catch (error) {
  logger.error("Admin password not saved", { error });
  process.exitCode = 1;
} finally {
  input.close();
  await pool?.end();
}
