import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { createCode, hashCode, hashToken, isSameHash } from "./tokens.ts";

export const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const RESEND_SECONDS = 60;
const MAX_CODES_PER_HOUR = 5;

export type CodeRequestResult = "sent" | "too_soon" | "too_many";

/**
 * Create a login code and send it. A new code replaces the previous ones.
 *
 * Args :
 * pool (Pool): database pool.
 * email (string): normalised address.
 * deliver (function): sends the code to the address.
 * now (Date): current instant.
 *
 * Return :
 * "sent", or the reason why no code was sent (Promise<CodeRequestResult>)
 */
export async function requestLoginCode(
  pool: Pool,
  email: string,
  deliver: (code: string) => Promise<void>,
  now: Date = new Date(),
): Promise<CodeRequestResult> {
  const code: string = createCode();
  let codeId: number = 0;

  const connection: PoolConnection = await pool.getConnection();
  // Requests for one address run one at a time, so the limits cannot be bypassed
  const lockName: string = hashToken(email);
  try {
    const [locks] = await connection.query<RowDataPacket[]>("SELECT GET_LOCK(?, 5) AS locked", [lockName]);
    if (locks[0].locked !== 1) return "too_soon";
    try {
      const [recent] = await connection.query<RowDataPacket[]>(
        `SELECT COUNT(*) AS total, COALESCE(MAX(created_at) > ?, 0) AS is_too_soon
         FROM login_codes WHERE email = ? AND created_at > ?`,
        [new Date(now.getTime() - RESEND_SECONDS * 1000), email, new Date(now.getTime() - 3_600_000)],
      );
      if (recent[0].total >= MAX_CODES_PER_HOUR) return "too_many";
      if (recent[0].is_too_soon) return "too_soon";

      await connection.query("UPDATE login_codes SET used_at = ? WHERE email = ? AND used_at IS NULL", [now, email]);
      const [inserted] = await connection.query<ResultSetHeader>(
        "INSERT INTO login_codes (email, code_hash, expires_at, created_at) VALUES (?, ?, ?, ?)",
        [email, hashCode(email, code), new Date(now.getTime() + CODE_MINUTES * 60_000), now],
      );
      codeId = inserted.insertId;
    } finally {
      await connection.query("SELECT RELEASE_LOCK(?)", [lockName]);
    }
  } finally {
    connection.release();
  }

  try {
    await deliver(code);
  } catch (error) {
    // A code that never left must not count against the customer
    await pool.query("DELETE FROM login_codes WHERE id = ?", [codeId]);
    throw error;
  }
  return "sent";
}

/**
 * Check a login code. Each code works once and accepts 5 attempts.
 *
 * Args :
 * pool (Pool): database pool.
 * email (string): normalised address.
 * code (string): code typed by the customer.
 * now (Date): current instant.
 *
 * Return :
 * True when the code is right (Promise<boolean>)
 */
export async function verifyLoginCode(
  pool: Pool,
  email: string,
  code: string,
  now: Date = new Date(),
): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, code_hash FROM login_codes WHERE email = ? AND used_at IS NULL AND expires_at > ? ORDER BY id DESC LIMIT 1",
    [email, now],
  );
  if (!rows[0]) return false;

  // Count the attempt before comparing, so parallel guesses cannot exceed the limit
  const [counted] = await pool.query<ResultSetHeader>(
    "UPDATE login_codes SET attempts = attempts + 1 WHERE id = ? AND used_at IS NULL AND attempts < ?",
    [rows[0].id, MAX_ATTEMPTS],
  );
  if (counted.affectedRows === 0 || !isSameHash(rows[0].code_hash, hashCode(email, code))) return false;

  const [used] = await pool.query<ResultSetHeader>("UPDATE login_codes SET used_at = ? WHERE id = ? AND used_at IS NULL", [
    now, rows[0].id,
  ]);
  return used.affectedRows === 1;
}
