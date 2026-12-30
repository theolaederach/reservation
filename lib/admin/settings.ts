import type { Pool, RowDataPacket } from "mysql2/promise";
import type { Queryable } from "../booking/calendar.ts";
import type { Interval } from "../booking/slots.ts";
import { WEEKDAYS } from "../content/activities.ts";
import { withTransaction } from "../db/pool.ts";
import { isUsableIban } from "../invoices/invoices.ts";
import type { InvoiceAccount } from "../invoices/invoices.ts";
import { AdminError } from "./forms.ts";

export type Delays = {
  minNoticeHours: number;
  moveNoticeHours: number;
  bufferMinutes: number;
  holdMinutes: number;
};

/**
 * Read the usual hours of the farm, or the own hours of an activity.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * activityId (number | null): activity to read, null for the farm.
 *
 * Return :
 * The periods of each day, Monday first (Promise<Interval[][]>)
 */
export async function getWeek(db: Queryable, activityId: number | null): Promise<Interval[][]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT weekday, start_minute, end_minute FROM opening_hours WHERE activity_id <=> ? ORDER BY start_minute",
    [activityId],
  );
  return WEEKDAYS.map((_, index) =>
    rows.filter((row) => row.weekday === index + 1).map((row) => ({ start: row.start_minute, end: row.end_minute })),
  );
}

/**
 * Check the opening hours of a week.
 *
 * Args :
 * week (Interval[][]): periods of each day, Monday first.
 *
 * Return :
 * Nothing, unusable hours throw an AdminError (void)
 */
export function validateWeek(week: Interval[][]): void {
  if (week.every((periods) => periods.length === 0)) throw new AdminError("Indiquez au moins une plage d'ouverture.");
  week.forEach((periods, index) => {
    if (!periods.every((period) => period.start < period.end)) {
      throw new AdminError(`${WEEKDAYS[index]} : indiquez un début et une fin, la fin après le début.`);
    }
    const sorted: Interval[] = [...periods].sort((a, b) => a.start - b.start);
    if (sorted.some((period, line) => line > 0 && period.start < sorted[line - 1].end)) {
      throw new AdminError(`${WEEKDAYS[index]} : deux plages se chevauchent.`);
    }
  });
}

/**
 * Replace the usual hours of the farm, or the own hours of an activity.
 *
 * Args :
 * pool (Pool): database pool.
 * activityId (number | null): activity to change, null for the farm.
 * week (Interval[][] | null): periods of each day, null to make an activity follow the farm again.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveWeek(pool: Pool, activityId: number | null, week: Interval[][] | null): Promise<void> {
  if (week) validateWeek(week);
  else if (activityId === null) throw new AdminError("Indiquez au moins une plage d'ouverture.");
  await withTransaction(pool, async (connection) => {
    // One lock for every week, so two saves never add up
    await connection.query("SELECT id FROM settings WHERE id = 1 FOR UPDATE");
    const [activities] = await connection.query<RowDataPacket[]>("SELECT id FROM activities WHERE id = ?", [activityId]);
    if (activityId !== null && !activities[0]) throw new AdminError("Cette activité n'existe plus.");
    await connection.query("DELETE FROM opening_hours WHERE activity_id <=> ?", [activityId]);
    if (!week) return;
    await connection.query("INSERT INTO opening_hours (activity_id, weekday, start_minute, end_minute) VALUES ?", [
      week.flatMap((periods, index) => periods.map((period) => [activityId, index + 1, period.start, period.end])),
    ]);
  });
}

/**
 * Change the booking delays. Slots already held keep their own expiry.
 *
 * Args :
 * pool (Pool): database pool.
 * delays (Delays): new delays, already checked.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveDelays(pool: Pool, delays: Delays): Promise<void> {
  await pool.query(
    "UPDATE settings SET min_notice_hours = ?, move_notice_hours = ?, buffer_minutes = ?, hold_minutes = ? WHERE id = 1",
    [delays.minNoticeHours, delays.moveNoticeHours, delays.bufferMinutes, delays.holdMinutes],
  );
}

/**
 * Change the explanation of why adults count in the group.
 *
 * Args :
 * pool (Pool): database pool.
 * text (string): new text.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveAdultsInfo(pool: Pool, text: string): Promise<void> {
  await pool.query("UPDATE settings SET adults_info = ? WHERE id = 1", [text]);
}

export type MailTemplate = { subject: string; body: string };

/**
 * Read the email prepared when the farm cancels a period.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 *
 * Return :
 * The subject and text, with their variables (Promise<MailTemplate>)
 */
export async function getCancellationTemplate(db: Queryable): Promise<MailTemplate> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT cancellation_subject, cancellation_body FROM settings WHERE id = 1");
  if (!rows[0]) throw new Error("The settings row is missing");
  return { subject: rows[0].cancellation_subject, body: rows[0].cancellation_body };
}

/**
 * Change the email prepared when the farm cancels a period.
 *
 * Args :
 * pool (Pool): database pool.
 * template (MailTemplate): new subject and text.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveCancellationTemplate(pool: Pool, template: MailTemplate): Promise<void> {
  await pool.query("UPDATE settings SET cancellation_subject = ?, cancellation_body = ? WHERE id = 1", [
    template.subject, template.body,
  ]);
}

/**
 * Change the account that receives the payments of the invoices. Invoices already sent keep theirs.
 *
 * Args :
 * pool (Pool): database pool.
 * account (InvoiceAccount): IBAN and name of the account holder.
 *
 * Return :
 * Nothing, an unusable account throws an AdminError (Promise<void>)
 */
export async function saveInvoiceAccount(pool: Pool, account: InvoiceAccount): Promise<void> {
  const iban: string = account.iban.replace(/\s/g, "").toUpperCase();
  if (!isUsableIban(iban)) {
    throw new AdminError("Cet IBAN n'est pas valable. Indiquez l'IBAN suisse habituel du compte, pas un QR-IBAN.");
  }
  await pool.query("UPDATE settings SET invoice_iban = ?, invoice_creditor = ? WHERE id = 1", [iban, account.creditor]);
}
