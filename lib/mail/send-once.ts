import type { Pool, ResultSetHeader } from "mysql2/promise";

/**
 * Send an email once, even when several requests try at the same time.
 *
 * Args :
 * pool (Pool): database pool.
 * reservationId (number): reservation concerned by the email.
 * column (string): column that records the sending.
 * send (function): sends the email.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function sendOnce(
  pool: Pool,
  reservationId: number,
  column: "confirmation_sent_at" | "farm_notified_at" | "reminder_sent_at",
  send: () => Promise<void>,
): Promise<void> {
  const [claimed] = await pool.query<ResultSetHeader>(
    `UPDATE reservations SET ${column} = UTC_TIMESTAMP() WHERE id = ? AND ${column} IS NULL`,
    [reservationId],
  );
  if (claimed.affectedRows === 0) return;
  try {
    await send();
  } catch (error) {
    // Give the claim back, so the next attempt can send it
    await pool.query(`UPDATE reservations SET ${column} = NULL WHERE id = ?`, [reservationId]);
    throw error;
  }
}
