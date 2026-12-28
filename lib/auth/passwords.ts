import { randomBytes, scrypt } from "node:crypto";
import { isSameHash } from "./tokens.ts";

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 200;

// Compared when the account does not exist, so the answer takes the same time
const UNKNOWN_HASH = `${"0".repeat(32)}:${"0".repeat(64)}`;

/**
 * Derive a key from a password. Slow on purpose, to make guessing expensive.
 *
 * Args :
 * password (string): password to derive.
 * salt (string): random text stored next to the hash.
 *
 * Return :
 * The key in hexadecimal (Promise<string>)
 */
function deriveKey(password: string, salt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    // N = 2^15 needs 32 MiB, slightly above the default memory limit
    scrypt(password.normalize("NFKC"), salt, 32, { N: 32_768, r: 8, p: 1, maxmem: 67_108_864 }, (error, key) =>
      error ? reject(error) : resolve(key.toString("hex")),
    );
  });
}

/**
 * Tell whether a new password has an accepted length.
 *
 * Args :
 * password (string): new password.
 *
 * Return :
 * True when it can be saved (boolean)
 */
export function isValidPassword(password: string): boolean {
  return password.length >= MIN_PASSWORD_LENGTH && password.length <= MAX_PASSWORD_LENGTH;
}

/**
 * Hash a password with a new salt.
 *
 * Args :
 * password (string): password to store.
 *
 * Return :
 * The salt and the hash, separated by a colon (Promise<string>)
 */
export async function hashPassword(password: string): Promise<string> {
  const salt: string = randomBytes(16).toString("hex");
  return `${salt}:${await deriveKey(password, salt)}`;
}

/**
 * Compare a typed password with a stored one.
 *
 * Args :
 * password (string): typed password.
 * stored (string | null): value written by hashPassword, null for an unknown account.
 *
 * Return :
 * True when they are the same (Promise<boolean>)
 */
export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (password.length > MAX_PASSWORD_LENGTH) return false;
  const [salt, expected] = (stored ?? UNKNOWN_HASH).split(":");
  const isSame: boolean = isSameHash(await deriveKey(password, salt), expected);
  return isSame && stored !== null;
}
