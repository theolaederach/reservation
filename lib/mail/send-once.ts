import type { Pool, ResultSetHeader } from "mysql2/promise";

/**
 * Send an email once, even when several requests try at the same time.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): reservation, voucher, invoice or school support concerned by the email.
 * column (string): column that records the sending.
 * send (function): sends the email.
 * table (string): table of the row, reservations by default.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function sendOnce(
  pool: Pool,
  id: number,
  column: "confirmation_sent_at" | "farm_notified_at" | "reminder_sent_at" | "farm_alerted_at" | "preparation_sent_at" | "statement_sent_at",
  send: () => Promise<void>,
  table: "reservations" | "vouchers" | "invoices" | "school_supports" = "reservations",
): Promise<void> {
  const [claimed] = await pool.query<ResultSetHeader>(
    `UPDATE ${table} SET ${column} = UTC_TIMESTAMP() WHERE id = ? AND ${column} IS NULL`,
    [id],
  );
  if (claimed.affectedRows === 0) return;
  try {
    await send();
  } catch (error) {
    // Give the claim back, so the next attempt can send it
    await pool.query(`UPDATE ${table} SET ${column} = NULL WHERE id = ?`, [id]);
    throw error;
  }
}
