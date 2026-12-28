import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { logger } from "../logger.ts";
import { createCode, hashCode, hashToken, isSameHash } from "./tokens.ts";

export const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const RESEND_SECONDS = 60;
const MAX_CODES_PER_HOUR = 5;
const MAX_CODES_PER_VISITOR = 10;

/** Where a code works. The limits per address are separate, the limit per visitor is shared. */
export type CodePurpose = "customer" | "admin";

export type CodeRequestResult = "sent" | "too_soon" | "too_many" | "visitor_limit";

/**
 * Create a login code and send it. A new code replaces the previous ones.
 *
 * Args :
 * pool (Pool): database pool.
 * email (string): normalised address.
 * visitorHash (string | null): visitor who asks, null when unknown.
 * deliver (function): sends the code to the address.
 * now (Date): current instant.
 * purpose (CodePurpose): customer area or admin panel.
 *
 * Return :
 * "sent", or the reason why no code was sent (Promise<CodeRequestResult>)
 */
export async function requestLoginCode(
  pool: Pool,
  email: string,
  visitorHash: string | null,
  deliver: (code: string) => Promise<void>,
  now: Date = new Date(),
  purpose: CodePurpose = "customer",
): Promise<CodeRequestResult> {
  const code: string = createCode();
  let codeId: number = 0;

  const connection: PoolConnection = await pool.getConnection();
  // Requests of one visitor or for one address run one at a time, so the limits cannot be bypassed.
  // The visitor always comes first: a constant order prevents deadlocks
  const lockNames: string[] = [...(visitorHash ? [visitorHash] : []), hashToken(`${purpose}:${email}`)];
  try {
    try {
      for (const lockName of lockNames) {
        const [locks] = await connection.query<RowDataPacket[]>("SELECT GET_LOCK(?, 5) AS locked", [lockName]);
        if (locks[0].locked !== 1) return "too_soon";
      }
      const [recent] = await connection.query<RowDataPacket[]>(
        `SELECT COUNT(*) AS total, COALESCE(MAX(created_at) > ?, 0) AS is_too_soon
         FROM login_codes WHERE email = ? AND purpose = ? AND created_at > ?`,
        [new Date(now.getTime() - RESEND_SECONDS * 1000), email, purpose, new Date(now.getTime() - 3_600_000)],
      );
      if (recent[0].total >= MAX_CODES_PER_HOUR) return "too_many";
      if (recent[0].is_too_soon) return "too_soon";
      if (visitorHash) {
        const [visits] = await connection.query<RowDataPacket[]>(
          "SELECT COUNT(*) AS total FROM login_codes WHERE visitor_hash = ? AND created_at > ?",
          [visitorHash, new Date(now.getTime() - 3_600_000)],
        );
        if (visits[0].total >= MAX_CODES_PER_VISITOR) {
          logger.warn("Visitor limit reached", { action: "login_code" });
          return "visitor_limit";
        }
      }

      await connection.query("UPDATE login_codes SET used_at = ? WHERE email = ? AND purpose = ? AND used_at IS NULL", [now, email, purpose]);
      const [inserted] = await connection.query<ResultSetHeader>(
        "INSERT INTO login_codes (email, purpose, visitor_hash, code_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        [email, purpose, visitorHash, hashCode(email, code), new Date(now.getTime() + CODE_MINUTES * 60_000), now],
      );
      codeId = inserted.insertId;
    } finally {
      await connection.query("SELECT RELEASE_ALL_LOCKS()");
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
 * purpose (CodePurpose): customer area or admin panel.
 *
 * Return :
 * True when the code is right (Promise<boolean>)
 */
export async function verifyLoginCode(
  pool: Pool,
  email: string,
  code: string,
  now: Date = new Date(),
  purpose: CodePurpose = "customer",
): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, code_hash FROM login_codes WHERE email = ? AND purpose = ? AND used_at IS NULL AND expires_at > ? ORDER BY id DESC LIMIT 1",
    [email, purpose, now],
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
