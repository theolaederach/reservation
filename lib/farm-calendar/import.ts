import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import { lockDate } from "../booking/calendar.ts";
import { addDays, addMonths, farmToday, toInstant } from "../booking/time.ts";
import { withTransaction } from "../db/pool.ts";
import { logger } from "../logger.ts";
import type { Mail } from "../mail/mailer.ts";
import { buildCalendarConflictMail } from "../mail/reservation.ts";
import type { CalendarConflict } from "../mail/reservation.ts";
import type { CalendarClient } from "./caldav.ts";
import { isSiteEvent } from "./event.ts";
import { withLock } from "../db/lock.ts";
import { parseEvents } from "./parse.ts";
import type { DayPeriod } from "./parse.ts";

// Customers can book up to 12 months ahead, until the end of the month
const MONTHS_READ = 13;

export type ImportResult = { added: number; removed: number; failed: number };
type Block = DayPeriod & { eventKey: string; label: string };
type SavedBlock = Block & { id: number };

/**
 * Block the periods of the events added by hand in the farm's calendar. Safe to repeat.
 *
 * Any error leaves the known blocks in place.
 *
 * Args :
 * pool (Pool): database pool.
 * client (CalendarClient): access to the calendar.
 * send (function): sends an email.
 * now (Date): current instant.
 *
 * Return :
 * The number of blocks added and removed and of failures, or null when another run is in progress (Promise<ImportResult | null>)
 */
export async function importBlocks(
  pool: Pool, client: CalendarClient, send: (mail: Mail) => Promise<void>, now: Date = new Date(),
): Promise<ImportResult | null> {
  return withLock(pool, "calendar", async () => {
    const today: string = farmToday(now);
    const lastDate: string = `${addMonths(today.slice(0, 7), MONTHS_READ)}-01`;
    const files: string[] = await client.list(toInstant(today, 0), toInstant(addDays(lastDate, 1), 0));
    const { events, unreadable } = parseEvents(files, today, lastDate);
    const blocks: Block[] = events
      .filter((event) => !isSiteEvent(event.uid))
      .flatMap(({ key, label, days }) => days.map((day) => ({ ...day, eventKey: key, label })));
    const result: ImportResult = { ...(await saveBlocks(pool, blocks, today, unreadable === 0)), failed: unreadable };
    if (unreadable === 0) await pool.query("UPDATE settings SET calendar_read_at = ? WHERE id = 1", [now]);
    try {
      await alertFarm(pool, send, now);
    } catch (error) {
      // The next run will try again
      result.failed += 1;
      logger.error("Calendar conflicts could not be sent", { error });
    }
    return result;
  });
}

/**
 * Write the differences between the calendar and the database.
 *
 * Args :
 * pool (Pool): database pool.
 * blocks (Block[]): periods of the calendar.
 * today (string): local date as "YYYY-MM-DD".
 * canRemove (boolean): false to keep the periods missing from the calendar.
 *
 * Return :
 * The number of blocks added and removed (Promise<{ added: number; removed: number }>)
 */
async function saveBlocks(
  pool: Pool, blocks: Block[], today: string, canRemove: boolean,
): Promise<{ added: number; removed: number }> {
  await pool.query("DELETE FROM calendar_blocks WHERE date < ?", [today]);
  const [rows] = await pool.query<RowDataPacket[]>("SELECT id, event_key, date, start_minute, end_minute, label FROM calendar_blocks");
  const saved: SavedBlock[] = rows.map((row) => ({
    id: row.id, eventKey: row.event_key, date: row.date, startMinute: row.start_minute, endMinute: row.end_minute, label: row.label,
  }));
  const identify = (block: Block): string => [block.eventKey, block.date, block.startMinute, block.endMinute].join("|");
  const wanted: Map<string, Block> = new Map(blocks.map((block) => [identify(block), block]));
  const known: Map<string, SavedBlock> = new Map(saved.map((block) => [identify(block), block]));

  const added: Block[] = [...wanted].filter(([id]) => !known.has(id)).map(([, block]) => block);
  const removed: SavedBlock[] = canRemove ? saved.filter((block) => !wanted.has(identify(block))) : [];
  const dates: string[] = [...new Set([...added, ...removed].map((block) => block.date))].sort();
  for (const date of dates) {
    const newBlocks: Block[] = added.filter((block) => block.date === date);
    const oldIds: number[] = removed.filter((block) => block.date === date).map((block) => block.id);
    await withTransaction(pool, async (connection: PoolConnection) => {
      // Wait for bookings in progress on this date
      await lockDate(connection, date);
      if (oldIds.length > 0) await connection.query("DELETE FROM calendar_blocks WHERE id IN (?)", [oldIds]);
      if (newBlocks.length > 0) {
        await connection.query("INSERT INTO calendar_blocks (event_key, date, start_minute, end_minute, label) VALUES ?", [
          newBlocks.map((block) => [block.eventKey, block.date, block.startMinute, block.endMinute, block.label]),
        ]);
      }
    });
  }
  // A new title changes nothing for customers and must not send another alert
  for (const [id, block] of known) {
    const label: string | undefined = wanted.get(id)?.label;
    if (label !== undefined && label !== block.label) {
      await pool.query("UPDATE calendar_blocks SET label = ? WHERE id = ?", [label, block.id]);
    }
  }
  return { added: added.length, removed: removed.length };
}

/**
 * Tell the farm once about the reservations that new blocks overlap.
 *
 * Args :
 * pool (Pool): database pool.
 * send (function): sends an email.
 * now (Date): current instant.
 *
 * Return :
 * Nothing (Promise<void>)
 */
async function alertFarm(pool: Pool, send: (mail: Mail) => Promise<void>, now: Date): Promise<void> {
  // Blocks that overlap an unfinished booking wait until it is paid or released
  const [blocks] = await pool.query<RowDataPacket[]>(
    `SELECT b.id FROM calendar_blocks b
     WHERE b.alerted_at IS NULL AND NOT EXISTS (
       SELECT 1 FROM reservations r
       WHERE r.date = b.date AND r.start_minute < COALESCE(b.end_minute, 1440) AND r.end_minute > COALESCE(b.start_minute, 0)
         AND (r.status = 'awaiting_payment' OR (r.status = 'hold' AND r.hold_expires_at > ?)))`,
    [now],
  );
  if (blocks.length === 0) return;
  const ids: number[] = blocks.map((block) => block.id);
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT r.public_id, r.date, r.start_minute, r.end_minute, r.contact_name, a.title, MIN(b.label) AS label
     FROM calendar_blocks b
     JOIN reservations r ON r.date = b.date AND r.status = 'confirmed'
       AND r.start_minute < COALESCE(b.end_minute, 1440) AND r.end_minute > COALESCE(b.start_minute, 0)
     JOIN activities a ON a.id = r.activity_id
     WHERE b.id IN (?) GROUP BY r.id ORDER BY r.date, r.start_minute`,
    [ids],
  );
  if (rows.length > 0) {
    const farmAddress: string | undefined = process.env.MAIL_NOTIFY;
    if (!farmAddress) {
      logger.warn("MAIL_NOTIFY is not set, the farm is not notified");
      return;
    }
    const conflicts: CalendarConflict[] = rows.map((row) => ({
      publicId: row.public_id, title: row.title, date: row.date, startMinute: row.start_minute, endMinute: row.end_minute,
      customer: row.contact_name ?? "", event: row.label,
    }));
    await send(buildCalendarConflictMail(conflicts, farmAddress));
  }
  await pool.query("UPDATE calendar_blocks SET alerted_at = ? WHERE id IN (?)", [now, ids]);
}
