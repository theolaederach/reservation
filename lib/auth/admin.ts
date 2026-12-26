import { randomBytes, scrypt } from "node:crypto";
import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { Queryable } from "../booking/calendar.ts";
import { createToken, hashToken, isSameHash } from "./tokens.ts";

export const ADMIN_SESSION_DAYS = 7;
export const MIN_PASSWORD_LENGTH = 12;
const MAX_FAILURES = 10;
const LOCK_MINUTES = 15;

export type LoginResult = { token: string } | { error: "not_configured" | "locked" | "wrong_password" };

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
 * Set the shared password of the panel and close every admin session.
 *
 * Args :
 * pool (Pool): database pool.
 * password (string): new password.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function setAdminPassword(pool: Pool, password: string): Promise<void> {
  if (password.length < MIN_PASSWORD_LENGTH || password.length > 200) {
    throw new Error(`The password must have between ${MIN_PASSWORD_LENGTH} and 200 characters`);
  }
  const salt: string = randomBytes(16).toString("hex");
  const hash: string = `${salt}:${await deriveKey(password, salt)}`;
  await pool.query(
    `INSERT INTO admin_credentials (id, password_hash, updated_at) VALUES (1, ?, UTC_TIMESTAMP())
     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), updated_at = VALUES(updated_at),
       failed_attempts = 0, locked_until = NULL`,
    [hash],
  );
  await pool.query("DELETE FROM sessions WHERE role = 'admin'");
}

/**
 * Check the password and open an admin session.
 *
 * Args :
 * pool (Pool): database pool.
 * password (string): password typed in the form.
 * now (Date): current instant.
 *
 * Return :
 * The session token, or the reason of the refusal (Promise<LoginResult>)
 */
export async function loginAdmin(pool: Pool, password: string, now: Date = new Date()): Promise<LoginResult> {
  const [rows] = await pool.query<RowDataPacket[]>("SELECT password_hash FROM admin_credentials WHERE id = 1");
  if (!rows[0]) return { error: "not_configured" };

  // The end of a lock gives a new series of attempts
  await pool.query(
    "UPDATE admin_credentials SET failed_attempts = 0, locked_until = NULL WHERE id = 1 AND locked_until <= ?",
    [now],
  );
  // Count the attempt before comparing, so parallel guesses cannot exceed the limit
  const [counted] = await pool.query<ResultSetHeader>(
    `UPDATE admin_credentials
     SET locked_until = IF(failed_attempts + 1 >= ?, ?, NULL), failed_attempts = failed_attempts + 1
     WHERE id = 1 AND failed_attempts < ?`,
    [MAX_FAILURES, new Date(now.getTime() + LOCK_MINUTES * 60_000), MAX_FAILURES],
  );
  if (counted.affectedRows === 0) return { error: "locked" };

  const [salt, expected] = String(rows[0].password_hash).split(":");
  if (password.length > 200 || !isSameHash(await deriveKey(password, salt), expected)) return { error: "wrong_password" };

  await pool.query("UPDATE admin_credentials SET failed_attempts = 0, locked_until = NULL WHERE id = 1");
  const token: string = createToken();
  await pool.query(
    "INSERT INTO sessions (token_hash, role, user_id, expires_at, created_at) VALUES (?, 'admin', NULL, ?, ?)",
    [hashToken(token), new Date(now.getTime() + ADMIN_SESSION_DAYS * 86_400_000), now],
  );
  return { token };
}

/**
 * Tell whether a token belongs to an open admin session.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * token (string): token from the cookie.
 * now (Date): current instant.
 *
 * Return :
 * True for a valid admin session (Promise<boolean>)
 */
export async function isAdminSession(db: Queryable, token: string, now: Date = new Date()): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT 1 FROM sessions WHERE token_hash = ? AND role = 'admin' AND expires_at > ?",
    [hashToken(token), now],
  );
  return rows.length > 0;
}
