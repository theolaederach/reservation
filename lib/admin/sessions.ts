import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import { lockDate } from "../booking/calendar.ts";
import type { Queryable } from "../booking/calendar.ts";
import { listSessions, SESSION_MORNING_END } from "../booking/sessions.ts";
import type { Session } from "../booking/sessions.ts";
import { farmToday, isoWeekday, isValidDate } from "../booking/time.ts";
import { withTransaction } from "../db/pool.ts";
import { formatDate, formatTime } from "../format.ts";
import { AdminError } from "./forms.ts";

const SATURDAY = 6;

export type SessionActivity = { id: number; title: string; isActive: boolean };

export type FamilyRate = {
  // Price of the first and the second child
  childCents: number;
  thirdChildCents: number;
  nextChildCents: number;
  adultCents: number;
  // Free with at least one child
  freeAdults: number;
  // Most people who pay in one family
  maxPayers: number;
  // Seats of a session, shared by every family
  capacity: number;
};

/**
 * Find the activity booked by session.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 *
 * Return :
 * The activity, or null when it does not exist (Promise<SessionActivity | null>)
 */
export async function getSessionActivity(db: Queryable): Promise<SessionActivity | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT id, title, is_active FROM activities WHERE session_capacity IS NOT NULL ORDER BY id LIMIT 1",
  );
  return rows[0] ? { id: rows[0].id, title: rows[0].title, isActive: Boolean(rows[0].is_active) } : null;
}

/**
 * Refuse a morning that already contains another activity.
 *
 * Args :
 * connection (PoolConnection): transaction that locked the date.
 * date (string): local date as "YYYY-MM-DD".
 * now (Date): current instant.
 *
 * Return :
 * Nothing, the reservations in the way are named in an AdminError (Promise<void>)
 */
async function checkFreeMorning(connection: PoolConnection, date: string, now: Date): Promise<void> {
  const [rows] = await connection.query<RowDataPacket[]>(
    `SELECT r.status, r.start_minute, r.contact_name, a.title FROM reservations r JOIN activities a ON a.id = r.activity_id
     WHERE r.date = ? AND r.start_minute < ? AND a.session_capacity IS NULL
       AND (r.status IN ('awaiting_payment', 'confirmed') OR (r.status = 'hold' AND r.hold_expires_at > ?))
     ORDER BY r.start_minute`,
    [date, SESSION_MORNING_END, now],
  );
  if (rows.length === 0) return;
  const names: string = rows
    .map((row) => `${formatTime(row.start_minute)} ${row.title} (${row.status === "confirmed" ? row.contact_name : "réservation en cours"})`)
    .join(", ");
  throw new AdminError(
    `Déjà réservé avant ${formatTime(SESSION_MORNING_END)} : ${names}. Déplacez ou annulez d'abord, puis ajoutez ce samedi.`,
  );
}

/**
 * Give the morning of a Saturday to the shared activity.
 *
 * Args :
 * pool (Pool): database pool.
 * date (string): local date as "YYYY-MM-DD".
 * note (string): short text shown to customers, empty for none.
 * now (Date): current instant.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function addSession(pool: Pool, date: string, note: string, now: Date = new Date()): Promise<void> {
  if (!isValidDate(date) || date < farmToday(now)) throw new AdminError("Indiquez une date à venir.");
  if (isoWeekday(date) !== SATURDAY) throw new AdminError(`Choisissez un samedi : cette date est un ${formatDate(date).split(" ")[0]}.`);
  await withTransaction(pool, async (connection) => {
    const activity: SessionActivity | null = await getSessionActivity(connection);
    if (!activity) throw new AdminError("L'activité du samedi matin n'existe pas.");
    // Wait for bookings in progress on this date
    await lockDate(connection, date);
    const [known] = await connection.query<RowDataPacket[]>("SELECT 1 FROM session_dates WHERE date = ?", [date]);
    if (known.length > 0) throw new AdminError("Ce samedi est déjà dans la liste.");
    await checkFreeMorning(connection, date, now);
    await connection.query("INSERT INTO session_dates (date, activity_id, note) VALUES (?, ?, ?)", [date, activity.id, note || null]);
  });
}

/**
 * Change the text shown next to a date.
 *
 * Args :
 * pool (Pool): database pool.
 * date (string): date of the session.
 * note (string): new text, empty for none.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveSessionNote(pool: Pool, date: string, note: string): Promise<void> {
  await pool.query("UPDATE session_dates SET note = ? WHERE date = ?", [note || null, date]);
}

/**
 * Give a morning back to the other activities. A session with families stays.
 *
 * Args :
 * pool (Pool): database pool.
 * date (string): date of the session.
 * now (Date): current instant.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function removeSession(pool: Pool, date: string, now: Date = new Date()): Promise<void> {
  if (!isValidDate(date)) throw new AdminError("Cette date n'est pas valable.");
  await withTransaction(pool, async (connection) => {
    // Nobody can book while the seats are counted
    await lockDate(connection, date);
    const [session]: Session[] = await listSessions(connection, [date, date], now);
    if (session && session.families > 0) {
      throw new AdminError("Des familles sont inscrites à ce samedi. Annulez d'abord leurs réservations dans la page Annulation.");
    }
    await connection.query("DELETE FROM session_dates WHERE date = ?", [date]);
  });
}

/**
 * Read the prices and limits of the shared activity.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * activityId (number): activity to read.
 *
 * Return :
 * The prices and limits, or null for a usual activity (Promise<FamilyRate | null>)
 */
export async function getFamilyRate(db: Queryable, activityId: number): Promise<FamilyRate | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT r.*, a.session_capacity FROM rates r JOIN activities a ON a.id = r.activity_id
     WHERE a.id = ? AND a.session_capacity IS NOT NULL AND r.third_child_cents IS NOT NULL`,
    [activityId],
  );
  const row: RowDataPacket | undefined = rows[0];
  if (!row) return null;
  return {
    childCents: row.extra_child_cents, thirdChildCents: row.third_child_cents, nextChildCents: row.next_child_cents,
    adultCents: row.extra_adult_cents, freeAdults: row.included_adults, maxPayers: row.max_people,
    capacity: row.session_capacity,
  };
}

/**
 * Change the prices and limits of the shared activity. Existing reservations keep their price.
 *
 * Args :
 * pool (Pool): database pool.
 * activityId (number): activity to change.
 * rate (FamilyRate): new prices and limits, with NaN for each amount that is not valid.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveFamilyRate(pool: Pool, activityId: number, rate: FamilyRate): Promise<void> {
  // Online payments refuse 0, and a family always has one of these two
  if (!(rate.childCents > 0 && rate.adultCents > 0)) throw new AdminError("Le prix du 1er enfant et de l'adulte doit dépasser 0, par exemple 40.");
  if (!(rate.thirdChildCents >= 0 && rate.nextChildCents >= 0)) throw new AdminError("Indiquez un prix valable pour chaque enfant, par exemple 30.");
  if (rate.capacity < rate.maxPayers + rate.freeAdults) throw new AdminError("Le nombre de places doit suffire au plus grand groupe.");
  await withTransaction(pool, async (connection) => {
    if (!(await getFamilyRate(connection, activityId))) throw new AdminError("Cette activité n'a pas de tarif par famille.");
    await connection.query("UPDATE activities SET session_capacity = ? WHERE id = ?", [rate.capacity, activityId]);
    await connection.query(
      `UPDATE rates SET extra_child_cents = ?, third_child_cents = ?, next_child_cents = ?, extra_adult_cents = ?,
         included_adults = ?, max_people = ? WHERE activity_id = ?`,
      [rate.childCents, rate.thirdChildCents, rate.nextChildCents, rate.adultCents, rate.freeAdults, rate.maxPayers, activityId],
    );
  });
}
