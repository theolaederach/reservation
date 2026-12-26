import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import { getStartTimes } from "./slots.ts";
import type { Interval } from "./slots.ts";
import { isoWeekday, isValidDate, toInstant } from "./time.ts";

export type Queryable = Pool | PoolConnection;

export type Settings = {
  bufferMinutes: number;
  stepMinutes: number;
  minNoticeHours: number;
  holdMinutes: number;
  maxCustomerMoves: number;
};

/**
 * Read the booking settings.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 *
 * Return :
 * The settings (Promise<Settings>)
 */
export async function getSettings(db: Queryable): Promise<Settings> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM settings WHERE id = 1");
  if (!rows[0]) throw new Error("The settings row is missing");
  return {
    bufferMinutes: rows[0].buffer_minutes,
    stepMinutes: rows[0].slot_step_minutes,
    minNoticeHours: rows[0].min_notice_hours,
    holdMinutes: rows[0].hold_minutes,
    maxCustomerMoves: rows[0].max_customer_moves,
  };
}

/**
 * Get the opening hours of an activity on a date.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * activityId (number): activity to check.
 * date (string): local date as "YYYY-MM-DD".
 *
 * Return :
 * The open periods, empty when the farm is closed (Promise<Interval[]>)
 */
async function getWindows(db: Queryable, activityId: number, date: string): Promise<Interval[]> {
  const [closed] = await db.query<RowDataPacket[]>(
    "SELECT id FROM closures WHERE ? BETWEEN date_from AND date_to LIMIT 1",
    [date],
  );
  if (closed.length > 0) return [];

  const [special] = await db.query<RowDataPacket[]>(
    "SELECT start_minute AS start, end_minute AS end FROM special_hours WHERE date = ?",
    [date],
  );
  if (special.length > 0) return special.map((row) => ({ start: row.start, end: row.end }));

  const [regular] = await db.query<RowDataPacket[]>(
    `SELECT start_minute AS start, end_minute AS end FROM opening_hours
     WHERE weekday = ? AND activity_id <=> (SELECT MAX(activity_id) FROM opening_hours WHERE activity_id = ?)`,
    [isoWeekday(date), activityId],
  );
  return regular.map((row) => ({ start: row.start, end: row.end }));
}

/**
 * Get every period already taken on a date, for all activities.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * date (string): local date as "YYYY-MM-DD".
 * now (Date): current instant, used to ignore expired holds.
 * ignoredReservationId (number): reservation being replaced, 0 for none.
 *
 * Return :
 * The busy periods (Promise<Interval[]>)
 */
async function getBusyPeriods(
  db: Queryable,
  date: string,
  now: Date,
  ignoredReservationId: number,
): Promise<Interval[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT start_minute AS start, end_minute AS end FROM reservations
     WHERE date = ? AND id <> ?
       AND (status IN ('awaiting_payment', 'confirmed') OR (status = 'hold' AND hold_expires_at > ?))
     UNION ALL
     SELECT start_minute, end_minute FROM blocks WHERE date = ?`,
    [date, ignoredReservationId, now, date],
  );
  return rows.map((row) => ({ start: row.start, end: row.end }));
}

/**
 * List the start times a customer can book.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * activityId (number): activity to book.
 * date (string): local date as "YYYY-MM-DD".
 * durationMinutes (number): length of the activity.
 * now (Date): current instant.
 * ignoredReservationId (number): reservation being replaced, 0 for none.
 *
 * Return :
 * The start times in minutes since midnight (Promise<number[]>)
 */
export async function getAvailableStarts(
  db: Queryable,
  activityId: number,
  date: string,
  durationMinutes: number,
  now: Date,
  ignoredReservationId: number = 0,
): Promise<number[]> {
  if (!isValidDate(date)) return [];
  const settings: Settings = await getSettings(db);
  const windows: Interval[] = await getWindows(db, activityId, date);
  if (windows.length === 0) return [];

  const busy: Interval[] = await getBusyPeriods(db, date, now, ignoredReservationId);
  // The shortest activity of the whole farm decides which gaps are still useful
  const [shortest] = await db.query<RowDataPacket[]>(
    `SELECT MIN(r.duration_minutes) AS minutes FROM rates r
     JOIN activities a ON a.id = r.activity_id WHERE a.is_active`,
  );
  const earliest: number = now.getTime() + settings.minNoticeHours * 3_600_000;

  return getStartTimes(windows, busy, {
    durationMinutes,
    shortestMinutes: shortest[0]?.minutes ?? durationMinutes,
    bufferMinutes: settings.bufferMinutes,
    stepMinutes: settings.stepMinutes,
  }).filter((start) => toInstant(date, start).getTime() >= earliest);
}

/**
 * Lock a date until the end of the transaction, so bookings are checked one at a time.
 *
 * Args :
 * connection (PoolConnection): connection with an open transaction.
 * date (string): local date as "YYYY-MM-DD".
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function lockDate(connection: PoolConnection, date: string): Promise<void> {
  // The upsert creates the row if needed and takes an exclusive lock on it
  await connection.query("INSERT INTO calendar_days (date) VALUES (?) ON DUPLICATE KEY UPDATE date = VALUES(date)", [date]);
}
