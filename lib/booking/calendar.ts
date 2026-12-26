import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import { getStartTimes } from "./slots.ts";
import type { Interval } from "./slots.ts";
import { isoWeekday, isValidDate, toInstant } from "./time.ts";

export type Queryable = Pool | PoolConnection;

export type Settings = {
  bufferMinutes: number;
  stepMinutes: number;
  minNoticeHours: number;
  moveNoticeHours: number;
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
    moveNoticeHours: rows[0].move_notice_hours,
    holdMinutes: rows[0].hold_minutes,
    maxCustomerMoves: rows[0].max_customer_moves,
  };
}

export type DatedInterval = Interval & { date: string };

/**
 * Keep the periods of one date.
 *
 * Args :
 * rows (DatedInterval[]): periods of several dates.
 * date (string): local date as "YYYY-MM-DD".
 *
 * Return :
 * The periods of that date (Interval[])
 */
function periodsOn(rows: DatedInterval[], date: string): Interval[] {
  return rows.filter((row) => row.date === date).map((row) => ({ start: row.start, end: row.end }));
}

/**
 * List the reserved and blocked periods of a range of dates.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * range ([string, string]): first and last local dates.
 * now (Date): current instant.
 * ignoredReservationId (number): reservation being replaced, 0 for none.
 *
 * Return :
 * The periods, without the preparation margin (Promise<DatedInterval[]>)
 */
export async function getBusyPeriods(
  db: Queryable,
  range: [string, string],
  now: Date,
  ignoredReservationId: number = 0,
): Promise<DatedInterval[]> {
  // Reservations of every activity count, except expired holds
  const [busy] = await db.query<(RowDataPacket & DatedInterval)[]>(
    `SELECT date, start_minute AS start, end_minute AS end FROM reservations
     WHERE date BETWEEN ? AND ? AND id <> ?
       AND (status IN ('awaiting_payment', 'confirmed') OR (status = 'hold' AND hold_expires_at > ?))
     UNION ALL
     SELECT date, start_minute, end_minute FROM blocks WHERE date BETWEEN ? AND ?`,
    [...range, ignoredReservationId, now, ...range],
  );
  return busy;
}

/**
 * List the start times a customer can book on each date of a range.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * activityId (number): activity to book.
 * dates (string[]): consecutive local dates as "YYYY-MM-DD".
 * durationMinutes (number): length of the activity.
 * now (Date): current instant.
 * ignoredReservationId (number): reservation being replaced, 0 for none.
 *
 * Return :
 * The start times in minutes since midnight, for dates that have some (Promise<Record<string, number[]>>)
 */
export async function getAvailability(
  db: Queryable,
  activityId: number,
  dates: string[],
  durationMinutes: number,
  now: Date,
  ignoredReservationId: number = 0,
): Promise<Record<string, number[]>> {
  if (dates.length === 0 || !dates.every(isValidDate)) return {};
  const range: [string, string] = [dates[0], dates[dates.length - 1]];
  const settings: Settings = await getSettings(db);

  const [closures] = await db.query<RowDataPacket[]>(
    "SELECT date_from, date_to FROM closures WHERE date_from <= ? AND date_to >= ?",
    [range[1], range[0]],
  );
  const [special] = await db.query<(RowDataPacket & DatedInterval)[]>(
    "SELECT date, start_minute AS start, end_minute AS end FROM special_hours WHERE date BETWEEN ? AND ?",
    range,
  );
  // An activity with its own hours ignores the farm defaults
  const [regular] = await db.query<RowDataPacket[]>(
    `SELECT weekday, start_minute AS start, end_minute AS end FROM opening_hours
     WHERE activity_id <=> (SELECT MAX(activity_id) FROM opening_hours WHERE activity_id = ?)`,
    [activityId],
  );
  const busy: DatedInterval[] = await getBusyPeriods(db, range, now, ignoredReservationId);
  // The shortest activity of the whole farm decides which gaps are still useful
  const [shortest] = await db.query<RowDataPacket[]>(
    `SELECT MIN(r.duration_minutes) AS minutes FROM rates r
     JOIN activities a ON a.id = r.activity_id WHERE a.is_active`,
  );

  const earliest: number = now.getTime() + settings.minNoticeHours * 3_600_000;
  const availability: Record<string, number[]> = {};
  for (const date of dates) {
    if (closures.some((closure) => closure.date_from <= date && closure.date_to >= date)) continue;
    const specialWindows: Interval[] = periodsOn(special, date);
    const windows: Interval[] =
      specialWindows.length > 0
        ? specialWindows
        : regular
            .filter((row) => row.weekday === isoWeekday(date))
            .map((row) => ({ start: row.start, end: row.end }));
    const starts: number[] = getStartTimes(windows, periodsOn(busy, date), {
      durationMinutes,
      shortestMinutes: shortest[0]?.minutes ?? durationMinutes,
      bufferMinutes: settings.bufferMinutes,
      stepMinutes: settings.stepMinutes,
    }).filter((start) => toInstant(date, start).getTime() >= earliest);
    if (starts.length > 0) availability[date] = starts;
  }
  return availability;
}

/**
 * List the start times a customer can book on one date.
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
  const days: Record<string, number[]> = await getAvailability(
    db, activityId, [date], durationMinutes, now, ignoredReservationId,
  );
  return days[date] ?? [];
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
