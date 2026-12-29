import type { RowDataPacket } from "mysql2/promise";
import type { Queryable } from "./calendar.ts";
import type { Interval } from "./slots.ts";
import { toInstant } from "./time.ts";

// A session lasts from 9:30 to 11:30, and the other activities start again at 13:30
export const SESSION_START = 570;
export const SESSION_END = 690;
export const SESSION_MORNING_END = 810;

export type Session = {
  date: string;
  note: string;
  activityId: number;
  slug: string;
  title: string;
  // False while the page of the activity is hidden
  isPublished: boolean;
  capacity: number;
  seatsTaken: number;
  // Never below zero, even when the farm accepted more people
  seatsLeft: number;
  families: number;
  // True when a closure or a block overlaps the session
  isSuspended: boolean;
};

/** What visitors may know about a session. */
export type PublicSession = Pick<Session, "date" | "note" | "slug" | "title" | "seatsLeft">;

/**
 * List the sessions of a range of dates, with their seats.
 *
 * Unfinished bookings take seats until they expire. Babies never take one.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * range ([string, string]): first and last local dates.
 * now (Date): current instant.
 * ignoredReservationId (number): reservation being moved, 0 for none.
 *
 * Return :
 * The sessions, in date order (Promise<Session[]>)
 */
export async function listSessions(
  db: Queryable, range: [string, string], now: Date, ignoredReservationId: number = 0,
): Promise<Session[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT s.date, s.note, a.id, a.slug, a.title, a.is_active, a.session_capacity,
       COUNT(r.id) AS families, COALESCE(SUM(r.children + r.juniors + r.teens + r.adults), 0) AS seats_taken,
       (EXISTS (SELECT 1 FROM closures c WHERE c.date_from <= s.date AND c.date_to >= s.date)
        OR EXISTS (SELECT 1 FROM blocks b WHERE b.date = s.date AND b.start_minute < ? AND b.end_minute > ?)
        OR EXISTS (SELECT 1 FROM calendar_blocks e WHERE e.date = s.date
          AND COALESCE(e.start_minute, 0) < ? AND COALESCE(e.end_minute, 1440) > ?)) AS is_suspended
     FROM session_dates s
     JOIN activities a ON a.id = s.activity_id
     LEFT JOIN reservations r ON r.activity_id = s.activity_id AND r.date = s.date AND r.id <> ?
       AND (r.status IN ('awaiting_payment', 'confirmed') OR (r.status = 'hold' AND r.hold_expires_at > ?))
     WHERE s.date BETWEEN ? AND ? GROUP BY s.date ORDER BY s.date`,
    [SESSION_END, SESSION_START, SESSION_END, SESSION_START, ignoredReservationId, now, ...range],
  );
  return rows.map((row) => {
    // The driver returns a SUM as text
    const seatsTaken: number = Number(row.seats_taken);
    const capacity: number = row.session_capacity ?? 0;
    return {
      date: row.date, note: row.note ?? "", activityId: row.id, slug: row.slug, title: row.title,
      isPublished: Boolean(row.is_active), capacity, seatsTaken, seatsLeft: Math.max(0, capacity - seatsTaken),
      families: Number(row.families), isSuspended: Boolean(row.is_suspended),
    };
  });
}

/**
 * Keep the sessions that customers can still consider, full ones included.
 *
 * Args :
 * sessions (Session[]): sessions to filter.
 * noticeHours (number): hours needed between a booking and its start.
 * now (Date): current instant.
 *
 * Return :
 * The sessions without the details of the farm (PublicSession[])
 */
export function toPublicSessions(sessions: Session[], noticeHours: number, now: Date): PublicSession[] {
  const earliest: number = now.getTime() + noticeHours * 3_600_000;
  return sessions
    .filter((session) => session.isPublished && !session.isSuspended)
    .filter((session) => toInstant(session.date, SESSION_START).getTime() >= earliest)
    .map(({ date, note, slug, title, seatsLeft }) => ({ date, note, slug, title, seatsLeft }));
}

/**
 * Remove the morning of a session from the opening hours of the other activities.
 *
 * A block would also add the usual margin, and refuse a start at 13:30.
 *
 * Args :
 * windows (Interval[]): opening hours in minutes since midnight.
 *
 * Return :
 * The hours left in the afternoon (Interval[])
 */
export function withoutMorning(windows: Interval[]): Interval[] {
  return windows
    .map(({ start, end }) => ({ start: Math.max(start, SESSION_MORNING_END), end }))
    .filter(({ start, end }) => start < end);
}

/**
 * Tell if an activity is booked by session, with other families.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * activityId (number): activity to read.
 *
 * Return :
 * True for a shared activity (Promise<boolean>)
 */
export async function isSessionActivity(db: Queryable, activityId: number): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT 1 FROM activities WHERE id = ? AND session_capacity IS NOT NULL", [activityId],
  );
  return rows.length > 0;
}
