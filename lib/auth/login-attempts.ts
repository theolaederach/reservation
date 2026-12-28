import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { Queryable } from "../booking/calendar.ts";
import { withLock } from "../db/lock.ts";
import { hashAdminEmail } from "./tokens.ts";

const MAX_FAILURES = 10;
const LOCK_MINUTES = 15;
const MAX_FAILURES_PER_VISITOR = 20;
const VISITOR_MINUTES = 60;

export type AttemptResult = "allowed" | "locked" | "visitor_limit";

/**
 * Count a password attempt before the password is compared, so parallel guesses cannot exceed the limits.
 *
 * A refused attempt is not counted, so it never makes the wait longer.
 *
 * Args :
 * pool (Pool): database pool.
 * email (string): normalised address, known or not.
 * visitorHash (string | null): visitor who tries, null when unknown.
 * now (Date): current instant.
 *
 * Return :
 * "allowed", or the limit that was reached (Promise<AttemptResult>)
 */
export async function registerAttempt(
  pool: Pool, email: string, visitorHash: string | null, now: Date = new Date(),
): Promise<AttemptResult> {
  const emailHash: string = hashAdminEmail(email);
  const result: AttemptResult | null = await withLock(pool, "admin-login", async (connection) => {
    const [recent] = await connection.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM admin_login_attempts WHERE email_hash = ? AND created_at > ?",
      [emailHash, new Date(now.getTime() - LOCK_MINUTES * 60_000)],
    );
    if (recent[0].total >= MAX_FAILURES) return "locked";
    if (visitorHash) {
      const [visits] = await connection.query<RowDataPacket[]>(
        "SELECT COUNT(*) AS total FROM admin_login_attempts WHERE visitor_hash = ? AND created_at > ?",
        [visitorHash, new Date(now.getTime() - VISITOR_MINUTES * 60_000)],
      );
      if (visits[0].total >= MAX_FAILURES_PER_VISITOR) return "visitor_limit";
    }
    await connection.query<ResultSetHeader>(
      "INSERT INTO admin_login_attempts (email_hash, visitor_hash, created_at) VALUES (?, ?, ?)", [emailHash, visitorHash, now],
    );
    return "allowed";
  });
  return result ?? "locked";
}

/**
 * Forget the attempts on an address, after a right password or a new one.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * email (string): normalised address.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function clearAttempts(db: Queryable, email: string): Promise<void> {
  await db.query("DELETE FROM admin_login_attempts WHERE email_hash = ?", [hashAdminEmail(email)]);
}
