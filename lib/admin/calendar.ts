import type { Pool, RowDataPacket } from "mysql2/promise";
import { lockDate } from "../booking/calendar.ts";
import type { Queryable } from "../booking/calendar.ts";
import { withTransaction } from "../db/pool.ts";

export type CalendarEntry = {
  id: number;
  date: string;
  dateTo: string;
  startMinute: number | null;
  endMinute: number | null;
  label: string;
};

export type EntryKind = "blocks" | "closures" | "special_hours";

/**
 * List the coming exceptions of the calendar.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * kind (EntryKind): blocked slots, closed days or special hours.
 * today (string): local date as "YYYY-MM-DD".
 *
 * Return :
 * The entries that are not over, in order (Promise<CalendarEntry[]>)
 */
export async function listEntries(db: Queryable, kind: EntryKind, today: string): Promise<CalendarEntry[]> {
  const queries: Record<EntryKind, string> = {
    blocks: "SELECT id, date, date AS date_to, start_minute, end_minute, reason AS label FROM blocks",
    closures: "SELECT id, date_from AS date, date_to, NULL AS start_minute, NULL AS end_minute, label FROM closures",
    special_hours: "SELECT id, date, date AS date_to, start_minute, end_minute, NULL AS label FROM special_hours",
  };
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT * FROM (${queries[kind]}) AS entries WHERE date_to >= ? ORDER BY date, start_minute, id`,
    [today],
  );
  return rows.map((row) => ({
    id: row.id, date: row.date, dateTo: row.date_to, startMinute: row.start_minute, endMinute: row.end_minute,
    label: row.label ?? "",
  }));
}

/**
 * Block a period by hand.
 *
 * Args :
 * pool (Pool): database pool.
 * date (string): local date as "YYYY-MM-DD".
 * startMinute (number): start in minutes since midnight.
 * endMinute (number): end in minutes since midnight.
 * reason (string): note for the farm.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function addBlock(
  pool: Pool, date: string, startMinute: number, endMinute: number, reason: string,
): Promise<void> {
  await withTransaction(pool, async (connection) => {
    // Wait for bookings in progress on this date
    await lockDate(connection, date);
    await connection.query("INSERT INTO blocks (date, start_minute, end_minute, reason) VALUES (?, ?, ?, ?)", [
      date, startMinute, endMinute, reason || null,
    ]);
  });
}

/**
 * Close the farm for one or more days.
 *
 * Args :
 * pool (Pool): database pool.
 * dateFrom (string): first closed date.
 * dateTo (string): last closed date.
 * label (string): reason, such as a holiday.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function addClosure(pool: Pool, dateFrom: string, dateTo: string, label: string): Promise<void> {
  await pool.query("INSERT INTO closures (date_from, date_to, label) VALUES (?, ?, ?)", [dateFrom, dateTo, label]);
}

/**
 * Add a period that replaces the usual hours of one date.
 *
 * Args :
 * pool (Pool): database pool.
 * date (string): local date as "YYYY-MM-DD".
 * startMinute (number): opening time in minutes since midnight.
 * endMinute (number): closing time in minutes since midnight.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function addSpecialHours(pool: Pool, date: string, startMinute: number, endMinute: number): Promise<void> {
  await pool.query("INSERT INTO special_hours (date, start_minute, end_minute) VALUES (?, ?, ?)", [
    date, startMinute, endMinute,
  ]);
}

/**
 * Remove an exception from the calendar.
 *
 * Args :
 * pool (Pool): database pool.
 * kind (EntryKind): blocked slots, closed days or special hours.
 * id (number): entry to remove.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function removeEntry(pool: Pool, kind: EntryKind, id: number): Promise<void> {
  await pool.query("DELETE FROM ?? WHERE id = ?", [kind, id]);
}

/**
 * Count the active reservations inside a period, to warn the admin.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * dateFrom (string): first date.
 * dateTo (string): last date.
 * startMinute (number): start of the period on each date.
 * endMinute (number): end of the period on each date.
 *
 * Return :
 * The number of reservations (Promise<number>)
 */
export async function countReservations(
  db: Queryable, dateFrom: string, dateTo: string, startMinute: number = 0, endMinute: number = 1440,
): Promise<number> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM reservations
     WHERE date BETWEEN ? AND ? AND status IN ('awaiting_payment', 'confirmed') AND start_minute < ? AND end_minute > ?`,
    [dateFrom, dateTo, endMinute, startMinute],
  );
  return rows[0].total;
}
