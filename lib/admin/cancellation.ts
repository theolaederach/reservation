import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { lockDate } from "../booking/calendar.ts";
import type { Queryable } from "../booking/calendar.ts";
import { isInvoiced } from "../booking/groups.ts";
import type { ReservationStatus } from "../booking/reservations.ts";
import { addDays, farmToday, isValidDate, toInstant } from "../booking/time.ts";
import { withTransaction } from "../db/pool.ts";
import { formatDate, formatTime } from "../format.ts";
import { AdminError, readText, readTime } from "./forms.ts";
import { getRescheduleLimit } from "./reservations.ts";
import type { MailTemplate } from "./settings.ts";

export const MAX_CANCELLED_DAYS = 31;
const DAY_MINUTES = 1440;

export type CancelledPeriod = { dateFrom: string; dateTo: string; startMinute: number; endMinute: number };

export type AffectedReservation = {
  publicId: string;
  status: ReservationStatus;
  title: string;
  date: string;
  startMinute: number;
  endMinute: number;
  name: string;
  email: string;
  phone: string;
  // Schools and childcare groups cannot choose another date online
  isGroup: boolean;
};

/**
 * Read and check the period to cancel.
 *
 * Args :
 * form (FormData): dates "du" and "au", times "de" and "a". Without times, whole days are cancelled.
 * now (Date): current instant.
 *
 * Return :
 * The period, an unusable one throws an AdminError (CancelledPeriod)
 */
export function readCancelledPeriod(form: FormData, now: Date = new Date()): CancelledPeriod {
  const dateFrom: string = readText(form, "du");
  const dateTo: string = readText(form, "au") || dateFrom;
  if (!isValidDate(dateFrom) || !isValidDate(dateTo)) throw new AdminError("Indiquez le premier jour.");
  if (dateFrom < farmToday(now)) throw new AdminError("Indiquez une date à venir.");
  if (dateTo < dateFrom) throw new AdminError("Le dernier jour doit suivre le premier.");
  if (dateTo > addDays(dateFrom, MAX_CANCELLED_DAYS - 1)) {
    throw new AdminError(`Annulez ${MAX_CANCELLED_DAYS} jours au maximum à la fois.`);
  }
  if (!readText(form, "de") && !readText(form, "a")) return { dateFrom, dateTo, startMinute: 0, endMinute: DAY_MINUTES };
  const startMinute: number = readTime(form, "de");
  const endMinute: number = readTime(form, "a");
  // The comparison is false when a time is missing
  if (!(startMinute < endMinute)) throw new AdminError("Indiquez une heure de fin après le début, ou aucune heure.");
  return { dateFrom, dateTo, startMinute, endMinute };
}

/**
 * List the reservations that overlap a period and are not over.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * period (CancelledPeriod): dates, and hours that apply to each date.
 * now (Date): current instant.
 *
 * Return :
 * Confirmed, unpaid and already cancelled reservations, in order (Promise<AffectedReservation[]>)
 */
export async function listAffected(
  db: Queryable, period: CancelledPeriod, now: Date = new Date(),
): Promise<AffectedReservation[]> {
  // A reservation cancelled by the farm keeps its old date until the customer chooses another one
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT r.*, a.title, a.audience FROM reservations r JOIN activities a ON a.id = r.activity_id
     WHERE r.status IN ('confirmed', 'awaiting_payment', 'to_reschedule')
       AND r.date BETWEEN ? AND ? AND r.start_minute < ? AND r.end_minute > ?
     ORDER BY r.date, r.start_minute, r.id`,
    [period.dateFrom, period.dateTo, period.endMinute, period.startMinute],
  );
  return rows
    .filter((row) => toInstant(row.date, row.end_minute) > now)
    .map((row) => ({
      publicId: row.public_id, status: row.status, title: row.title, date: row.date, startMinute: row.start_minute,
      endMinute: row.end_minute, name: row.contact_name ?? "", email: row.contact_email ?? "", phone: row.contact_phone ?? "",
      isGroup: isInvoiced(row.audience),
    }));
}

/**
 * Block a period and give the chosen customers 12 months to pick another date. Safe to repeat.
 *
 * Args :
 * pool (Pool): database pool.
 * period (CancelledPeriod): dates, and hours that apply to each date.
 * publicIds (string[]): reservations to cancel. Those outside the period are left alone.
 * reason (string): note for the farm, never shown to customers.
 * now (Date): current instant.
 *
 * Return :
 * The number of cancelled reservations (Promise<number>)
 */
export async function cancelPeriod(
  pool: Pool, period: CancelledPeriod, publicIds: string[], reason: string, now: Date = new Date(),
): Promise<number> {
  const { dateFrom, dateTo, startMinute, endMinute } = period;
  const overlap: string = "date BETWEEN ? AND ? AND start_minute < ? AND end_minute > ?";
  const limits: unknown[] = [dateFrom, dateTo, endMinute, startMinute];
  return withTransaction(pool, async (connection) => {
    for (let date: string = dateFrom; date <= dateTo; date = addDays(date, 1)) {
      // Wait for bookings in progress on this date
      await lockDate(connection, date);
      const [blocks] = await connection.query<RowDataPacket[]>(
        "SELECT id FROM blocks WHERE date = ? AND start_minute <= ? AND end_minute >= ? LIMIT 1", [date, startMinute, endMinute],
      );
      if (blocks[0]) continue;
      await connection.query("INSERT INTO blocks (date, start_minute, end_minute, reason) VALUES (?, ?, ?, ?)", [
        date, startMinute, endMinute, reason || null,
      ]);
    }
    // Nobody may pay for a slot that has just been cancelled
    await connection.query(`UPDATE reservations SET status = 'released' WHERE status = 'hold' AND ${overlap}`, limits);
    if (publicIds.length === 0) return 0;
    const [result] = await connection.query<ResultSetHeader>(
      `UPDATE reservations SET status = 'to_reschedule', reschedule_until = ?, arrived_at = NULL
       WHERE status = 'confirmed' AND ${overlap} AND public_id IN (?)`,
      [getRescheduleLimit(now), ...limits, publicIds],
    );
    return result.affectedRows;
  });
}

/**
 * Replace the variables of the cancellation email.
 *
 * Args :
 * template (MailTemplate): subject and text with {date}, {heures} and {lien}.
 * period (CancelledPeriod): cancelled period.
 * link (string): page where customers choose another date.
 *
 * Return :
 * The subject and text to send (MailTemplate)
 */
export function fillCancellationTemplate(template: MailTemplate, period: CancelledPeriod, link: string): MailTemplate {
  const { dateFrom, dateTo, startMinute, endMinute } = period;
  const isWholeDay: boolean = startMinute === 0 && endMinute === DAY_MINUTES;
  const values: Record<string, string> = {
    "{date}": dateFrom === dateTo ? formatDate(dateFrom) : `du ${formatDate(dateFrom)} au ${formatDate(dateTo)}`,
    "{heures}": isWholeDay ? "toute la journée" : `de ${formatTime(startMinute)} à ${formatTime(endMinute)}`,
    "{lien}": link,
  };
  const fill = (text: string): string => text.replace(/\{(?:date|heures|lien)\}/g, (name) => values[name]);
  return { subject: fill(template.subject), body: fill(template.body) };
}
