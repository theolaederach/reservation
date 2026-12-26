import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import { hashToken } from "../auth/tokens.ts";
import { getReservation } from "../booking/reservations.ts";
import type { Reservation } from "../booking/reservations.ts";
import { farmToday } from "../booking/time.ts";
import { logger } from "../logger.ts";
import type { CalendarClient } from "./caldav.ts";
import { buildFarmEvent } from "./event.ts";

const MAX_FAILURES = 3;
// A fixed date, so the hash only changes with the content of the event
const HASH_DATE = new Date(0);

export type CalendarResult = { written: number; removed: number; failed: number };

/**
 * Bring the farm's calendar up to date with the reservations. Safe to repeat.
 *
 * Comparing hashes finds every difference, including those left by a server failure.
 *
 * Args :
 * pool (Pool): database pool.
 * client (CalendarClient): access to the calendar.
 * now (Date): current instant.
 *
 * Return :
 * The number of events written, removed and failed (Promise<CalendarResult>)
 */
export async function syncCalendar(pool: Pool, client: CalendarClient, now: Date = new Date()): Promise<CalendarResult> {
  const result: CalendarResult = { written: 0, removed: 0, failed: 0 };
  const connection: PoolConnection = await pool.getConnection();
  try {
    // One run at a time, otherwise an old version could replace a newer one
    const [locks] = await connection.query<RowDataPacket[]>("SELECT GET_LOCK(CONCAT(DATABASE(), '.calendar'), 5) AS locked");
    // The recurring task will do the work later
    if (locks[0].locked !== 1) return result;
    try {
      await syncEvents(connection, client, now, result);
    } finally {
      await connection.query("SELECT RELEASE_LOCK(CONCAT(DATABASE(), '.calendar'))");
    }
  } finally {
    connection.release();
  }
  return result;
}

/**
 * Write or remove each event that differs from its reservation.
 *
 * Args :
 * connection (PoolConnection): connection that owns the lock.
 * client (CalendarClient): access to the calendar.
 * now (Date): current instant.
 * result (CalendarResult): counters to update.
 *
 * Return :
 * Nothing (Promise<void>)
 */
async function syncEvents(
  connection: PoolConnection, client: CalendarClient, now: Date, result: CalendarResult,
): Promise<void> {
  // Past events stay in the calendar as they are
  const [rows] = await connection.query<RowDataPacket[]>(
    `SELECT r.id, r.public_id, r.calendar_event_hash,
       EXISTS (SELECT 1 FROM payments p WHERE p.reservation_id = r.id AND p.mollie_id IS NULL AND p.status = 'open') AS is_due,
       EXISTS (SELECT 1 FROM payments p WHERE p.reservation_id = r.id AND p.status = 'paid' AND p.is_test) AS is_test
     FROM reservations r
     WHERE (r.status = 'confirmed' AND r.date >= ?) OR (r.status <> 'confirmed' AND r.calendar_event_hash IS NOT NULL)
     ORDER BY r.date, r.start_minute`,
    [farmToday(now)],
  );
  for (const row of rows) {
    const name: string = `${row.public_id}.ics`;
    try {
      const reservation: Reservation | null = await getReservation(connection, row.public_id);
      let hash: string | null = null;
      if (reservation?.status === "confirmed") {
        const write = (date: Date): string => buildFarmEvent(reservation, Boolean(row.is_test), Boolean(row.is_due), date);
        hash = hashToken(write(HASH_DATE));
        if (hash === row.calendar_event_hash) continue;
        await client.put(name, write(now));
        result.written += 1;
      } else if (row.calendar_event_hash !== null) {
        await client.remove(name);
        result.removed += 1;
      }
      await connection.query("UPDATE reservations SET calendar_event_hash = ? WHERE id = ?", [hash, row.id]);
    } catch (error) {
      result.failed += 1;
      logger.error("Calendar event could not be updated", { error, publicId: row.public_id });
      // The server is probably down, the recurring task will try again
      if (result.failed >= MAX_FAILURES) break;
    }
  }
}
