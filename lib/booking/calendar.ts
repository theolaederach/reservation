import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import { getStartTimes } from "./slots.ts";
import type { Interval } from "./slots.ts";
import { isSessionActivity, listSessions, SESSION_END, SESSION_START, withoutMorning } from "./sessions.ts";
import type { Session } from "./sessions.ts";
import { getSpecialHours, listSpecialPeriods } from "./special-periods.ts";
import type { SpecialPeriod } from "./special-periods.ts";
import { isoWeekday, isValidDate, toInstant } from "./time.ts";

// A farm that closes earlier has no evening, so no milking either
const EARLIEST_EVENING_CLOSING = 1020;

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
 * Shared sessions are left out: they accept several families, and keep the whole morning by themselves.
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
       AND activity_id NOT IN (SELECT id FROM activities WHERE session_capacity IS NOT NULL)
       AND (status IN ('awaiting_payment', 'confirmed') OR (status = 'hold' AND hold_expires_at > ?))
     UNION ALL
     SELECT date, start_minute, end_minute FROM blocks WHERE date BETWEEN ? AND ?
     UNION ALL
     SELECT date, start_minute, end_minute FROM calendar_blocks WHERE date BETWEEN ? AND ? AND start_minute IS NOT NULL`,
    [...range, ignoredReservationId, now, ...range, ...range],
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
 * people (number): seats needed, which only matter for a shared session.
 * endsAtClosing (boolean): true to keep only the starts that finish when the farm closes in the evening.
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
  people: number = 1,
  endsAtClosing: boolean = false,
): Promise<Record<string, number[]>> {
  if (dates.length === 0 || !dates.every(isValidDate)) return {};
  const range: [string, string] = [dates[0], dates[dates.length - 1]];
  const settings: Settings = await getSettings(db);
  const [activities] = await db.query<RowDataPacket[]>("SELECT min_notice_hours FROM activities WHERE id = ?", [activityId]);
  // Schools and childcare groups need a longer notice than the settings
  const noticeHours: number = activities[0]?.min_notice_hours ?? settings.minNoticeHours;
  const earliest: number = now.getTime() + noticeHours * 3_600_000;
  const sessions: Session[] = await listSessions(db, range, now, ignoredReservationId);

  if (await isSessionActivity(db, activityId)) {
    if (durationMinutes !== SESSION_END - SESSION_START) return {};
    const open: Session[] = sessions.filter((session) =>
      session.activityId === activityId && !session.isSuspended && session.seatsLeft >= people
        && toInstant(session.date, SESSION_START).getTime() >= earliest);
    return Object.fromEntries(open.map((session) => [session.date, [SESSION_START]]));
  }

  const [closures] = await db.query<RowDataPacket[]>(
    `SELECT date_from, date_to FROM closures WHERE date_from <= ? AND date_to >= ?
     UNION ALL
     SELECT date, date FROM calendar_blocks WHERE date BETWEEN ? AND ? AND start_minute IS NULL`,
    [range[1], range[0], ...range],
  );
  const special: SpecialPeriod[] = await listSpecialPeriods(db, ...range);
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

  const availability: Record<string, number[]> = {};
  for (const date of dates) {
    if (closures.some((closure) => closure.date_from <= date && closure.date_to >= date)) continue;
    const hours: Interval[] =
      getSpecialHours(special, activityId, date) ??
      regular
        .filter((row) => row.weekday === isoWeekday(date))
        .map((row) => ({ start: row.start, end: row.end }));
    const closing: number = Math.max(0, ...hours.map((period) => period.end));
    if (endsAtClosing && closing < EARLIEST_EVENING_CLOSING) continue;
    const windows: Interval[] = sessions.some((session) => session.date === date) ? withoutMorning(hours) : hours;
    const starts: number[] = getStartTimes(windows, periodsOn(busy, date), {
      durationMinutes,
      shortestMinutes: shortest[0]?.minutes ?? durationMinutes,
      bufferMinutes: settings.bufferMinutes,
      stepMinutes: settings.stepMinutes,
    }).filter((start) => toInstant(date, start).getTime() >= earliest && (!endsAtClosing || start + durationMinutes === closing));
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
 * people (number): seats needed, which only matter for a shared session.
 * endsAtClosing (boolean): true to keep only the starts that finish when the farm closes in the evening.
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
  people: number = 1,
  endsAtClosing: boolean = false,
): Promise<number[]> {
  const days: Record<string, number[]> = await getAvailability(
    db, activityId, [date], durationMinutes, now, ignoredReservationId, people, endsAtClosing,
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
