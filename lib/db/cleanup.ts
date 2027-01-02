import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { farmToday } from "../booking/time.ts";
import { withTransaction } from "./pool.ts";

// The limits on login codes count the codes of the last hour, so they are kept that long
const CODE_KEPT_HOURS = 1;
const ATTEMPT_KEPT_HOURS = 24;
const UNPAID_KEPT_DAYS = 30;
// After the activity. The privacy policy shows this value
export const COMMENT_KEPT_MONTHS = 12;

// After the visit, like the invoices. The privacy policy shows this value
export const DOCUMENT_KEPT_YEARS = 10;

export type CleanupResult = { sessions: number; codes: number; reservations: number; vouchers: number; comments: number; documents: number };

/**
 * Delete the reservations that were never paid, with their failed payments.
 *
 * Args :
 * pool (Pool): database pool.
 * now (Date): current instant.
 *
 * Return :
 * The number of deleted reservations (Promise<number>)
 */
async function deleteUnpaidReservations(pool: Pool, now: Date): Promise<number> {
  const limit = new Date(now.getTime() - UNPAID_KEPT_DAYS * 86_400_000);
  return withTransaction(pool, async (connection) => {
    // Any other payment status may hide received money: the farm must still see it
    const [rows] = await connection.query<RowDataPacket[]>(
      `SELECT r.id FROM reservations r
       WHERE r.status IN ('hold', 'released') AND r.created_at < ?
         AND NOT EXISTS (
           SELECT 1 FROM payments p
           WHERE p.reservation_id = r.id AND p.status NOT IN ('failed', 'canceled', 'expired')
         )
       FOR UPDATE`,
      [limit],
    );
    if (rows.length === 0) return 0;
    const ids: number[] = rows.map((row) => row.id);
    // Payments refer to the reservation, so they go first
    await connection.query("DELETE FROM payments WHERE reservation_id IN (?)", [ids]);
    const [deleted] = await connection.query<ResultSetHeader>("DELETE FROM reservations WHERE id IN (?)", [ids]);
    return deleted.affectedRows;
  });
}

/**
 * Delete the vouchers that were never paid, with their failed payments.
 *
 * Args :
 * pool (Pool): database pool.
 * now (Date): current instant.
 *
 * Return :
 * The number of deleted vouchers (Promise<number>)
 */
async function deleteUnpaidVouchers(pool: Pool, now: Date): Promise<number> {
  const limit = new Date(now.getTime() - UNPAID_KEPT_DAYS * 86_400_000);
  return withTransaction(pool, async (connection) => {
    const [rows] = await connection.query<RowDataPacket[]>(
      `SELECT v.id FROM vouchers v
       WHERE v.status IN ('draft', 'released') AND v.created_at < ?
         AND NOT EXISTS (
           SELECT 1 FROM payments p
           WHERE p.voucher_id = v.id AND p.status NOT IN ('failed', 'canceled', 'expired')
         )
       FOR UPDATE`,
      [limit],
    );
    if (rows.length === 0) return 0;
    const ids: number[] = rows.map((row) => row.id);
    await connection.query("DELETE FROM payments WHERE voucher_id IN (?)", [ids]);
    const [deleted] = await connection.query<ResultSetHeader>("DELETE FROM vouchers WHERE id IN (?)", [ids]);
    return deleted.affectedRows;
  });
}

/**
 * Erase the comments of old activities. The reservations stay, for the accounts of the farm.
 *
 * Args :
 * pool (Pool): database pool.
 * now (Date): current instant.
 *
 * Return :
 * The number of erased comments (Promise<number>)
 */
async function eraseOldComments(pool: Pool, now: Date): Promise<number> {
  const today: string = farmToday(now);
  // The online calendar holds a copy: an empty hash makes the next copy write the event again, without the comment.
  // A customer who can still choose another date keeps their comment
  const [erased] = await pool.query<ResultSetHeader>(
    `UPDATE reservations SET comment = NULL, calendar_event_hash = IF(calendar_event_hash IS NULL, NULL, '')
     WHERE comment IS NOT NULL AND date < ? - INTERVAL ${COMMENT_KEPT_MONTHS} MONTH
       AND NOT (status = 'to_reschedule' AND COALESCE(reschedule_until >= ?, FALSE))`,
    [today, today],
  );
  return erased.affectedRows;
}

/**
 * Delete expired sessions, old login codes and attempts, unpaid reservations, unpaid vouchers, old comments and old school sheets. Safe to repeat.
 *
 * Args :
 * pool (Pool): database pool.
 * now (Date): current instant.
 *
 * Return :
 * The number of deleted items of each kind (Promise<CleanupResult>)
 */
export async function deleteExpiredData(pool: Pool, now: Date = new Date()): Promise<CleanupResult> {
  const [sessions] = await pool.query<ResultSetHeader>("DELETE FROM sessions WHERE expires_at <= ?", [now]);
  const [codes] = await pool.query<ResultSetHeader>("DELETE FROM login_codes WHERE created_at < ?", [
    new Date(now.getTime() - CODE_KEPT_HOURS * 3_600_000),
  ]);
  await pool.query("DELETE FROM admin_login_attempts WHERE created_at < ?", [
    new Date(now.getTime() - ATTEMPT_KEPT_HOURS * 3_600_000),
  ]);
  const reservations: number = await deleteUnpaidReservations(pool, now);
  const vouchers: number = await deleteUnpaidVouchers(pool, now);
  const comments: number = await eraseOldComments(pool, now);
  const [documents] = await pool.query<ResultSetHeader>(
    `DELETE d FROM school_documents d JOIN reservations r ON r.id = d.reservation_id
     WHERE r.date < ? - INTERVAL ${DOCUMENT_KEPT_YEARS} YEAR`,
    [farmToday(now)],
  );
  return {
    sessions: sessions.affectedRows, codes: codes.affectedRows, reservations, vouchers, comments, documents: documents.affectedRows,
  };
}
