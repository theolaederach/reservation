import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { calculateSCORReferenceChecksum, isIBANValid, isQRIBAN } from "swissqrbill/utils";
import { hashToken } from "../auth/tokens.ts";
import type { Queryable } from "../booking/calendar.ts";
import { BookingError } from "../booking/errors.ts";
import { describeGroupParty, isInvoiced } from "../booking/groups.ts";
import type { GroupDetails } from "../booking/groups.ts";
import { getReservation } from "../booking/reservations.ts";
import type { Reservation } from "../booking/reservations.ts";
import { addDays, farmToday } from "../booking/time.ts";
import { withTransaction } from "../db/pool.ts";
import { formatDuration } from "../format.ts";

export const PAYMENT_DAYS = 30;
// A correction made long after the visit still leaves some time to pay
const MIN_PAYMENT_DAYS = 10;
export const MAX_UNPAID_BOOKINGS = 5;

export type InvoiceLine = { label: string; amountCents: number };

export type InvoiceAccount = { iban: string; creditor: string };

export type InvoiceContent = InvoiceAccount & {
  lines: InvoiceLine[];
  debtor: GroupDetails;
  visitDate: string;
};

export type Invoice = InvoiceContent & {
  id: number;
  number: string;
  status: "issued" | "replaced" | "cancelled";
  replacesNumber: string | null;
  amountCents: number;
  issuedOn: string;
  dueOn: string;
};

/**
 * Check an account number for the invoices.
 *
 * Args :
 * iban (string): account number without spaces.
 *
 * Return :
 * True for a Swiss or Liechtenstein IBAN. A QR-IBAN needs another kind of reference, so it is refused (boolean)
 */
export function isUsableIban(iban: string): boolean {
  return /^(CH|LI)\d{7}[0-9A-Z]{12}$/.test(iban) && isIBANValid(iban) && !isQRIBAN(iban);
}

/**
 * Build the payment reference of an invoice, in the ISO 11649 format.
 *
 * Args :
 * number (string): invoice number, such as "2027-0001".
 *
 * Return :
 * The reference, such as "RF4520270001" (string)
 */
export function getPaymentReference(number: string): string {
  const digits: string = number.replace(/\D/g, "");
  return `RF${calculateSCORReferenceChecksum(digits)}${digits}`;
}

/**
 * Choose the last day to pay.
 *
 * Args :
 * visitDate (string): date of the visit as "YYYY-MM-DD".
 * today (string): date of issue as "YYYY-MM-DD".
 *
 * Return :
 * The date, 30 days after the visit in most cases (string)
 */
export function getDueDate(visitDate: string, today: string): string {
  const usual: string = addDays(visitDate, PAYMENT_DAYS);
  const earliest: string = addDays(today, MIN_PAYMENT_DAYS);
  return usual > earliest ? usual : earliest;
}

/**
 * Read the account that receives the payments.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 *
 * Return :
 * The account, with an empty IBAN when the farm has not typed it (Promise<InvoiceAccount>)
 */
export async function getInvoiceAccount(db: Queryable): Promise<InvoiceAccount> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT invoice_iban, invoice_creditor FROM settings WHERE id = 1");
  return { iban: rows[0]?.invoice_iban ?? "", creditor: rows[0]?.invoice_creditor ?? "" };
}

/**
 * Convert a database row to an invoice.
 *
 * Args :
 * row (RowDataPacket): row of the invoices table.
 *
 * Return :
 * The invoice (Invoice)
 */
function toInvoice(row: RowDataPacket): Invoice {
  // MariaDB stores JSON as text, other servers return an object
  const content: InvoiceContent = typeof row.content === "string" ? JSON.parse(row.content) : row.content;
  return {
    ...content, id: row.id, number: row.number, status: row.status, replacesNumber: row.replaces_number,
    amountCents: row.amount_cents, issuedOn: row.issued_on, dueOn: row.due_on,
  };
}

/**
 * Read the latest invoice of a reservation.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * reservationId (number): reservation to read.
 *
 * Return :
 * The invoice, cancelled or not, or null when there is none (Promise<Invoice | null>)
 */
export async function getInvoice(db: Queryable, reservationId: number): Promise<Invoice | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT * FROM invoices WHERE reservation_id = ? AND status <> 'replaced' ORDER BY id DESC LIMIT 1", [reservationId],
  );
  return rows[0] ? toInvoice(rows[0]) : null;
}

/**
 * Read the lines added by the farm to a reservation.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * reservationId (number): reservation to read.
 *
 * Return :
 * The lines, a discount is negative (Promise<InvoiceLine[]>)
 */
export async function getExtraLines(db: Queryable, reservationId: number): Promise<InvoiceLine[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT label, amount_cents FROM reservation_lines WHERE reservation_id = ? ORDER BY id", [reservationId],
  );
  return rows.map((row) => ({ label: row.label, amountCents: row.amount_cents }));
}

/**
 * Take the next invoice number of the year. A rollback gives it back, so no number is missing.
 *
 * Args :
 * connection (PoolConnection): transaction connection.
 * year (string): year of issue.
 *
 * Return :
 * The number, such as "2027-0001" (Promise<string>)
 */
async function takeNumber(connection: PoolConnection, year: string): Promise<string> {
  // The row stays locked until the end of the transaction, so two invoices never share a number
  await connection.query(
    "INSERT INTO invoice_counters (year, last_number) VALUES (?, 1) ON DUPLICATE KEY UPDATE last_number = last_number + 1", [year],
  );
  const [rows] = await connection.query<RowDataPacket[]>("SELECT last_number FROM invoice_counters WHERE year = ?", [year]);
  return `${year}-${String(rows[0].last_number).padStart(4, "0")}`;
}

/**
 * Create the invoice of a reservation from its current state. It replaces the previous one.
 *
 * Args :
 * connection (PoolConnection): transaction that locked the reservation.
 * publicId (string): public identifier of the reservation.
 * now (Date): current instant.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function issueInvoice(connection: PoolConnection, publicId: string, now: Date): Promise<void> {
  const reservation: Reservation | null = await getReservation(connection, publicId);
  const account: InvoiceAccount = await getInvoiceAccount(connection);
  if (!reservation?.group || !account.iban || reservation.priceCents <= 0) throw new BookingError("invoice_unavailable");

  const previous: Invoice | null = await getInvoice(connection, reservation.id);
  const extras: InvoiceLine[] = await getExtraLines(connection, reservation.id);
  const extraCents: number = extras.reduce((total, line) => total + line.amountCents, 0);
  const label: string = [
    reservation.title, formatDuration(reservation.endMinute - reservation.startMinute),
    describeGroupParty(reservation.party, reservation.audience),
  ].join(", ");
  const content: InvoiceContent = {
    ...account, debtor: reservation.group, visitDate: reservation.date,
    lines: [{ label, amountCents: reservation.priceCents - extraCents }, ...extras],
  };
  const today: string = farmToday(now);
  await connection.query("UPDATE invoices SET status = 'replaced' WHERE reservation_id = ? AND status = 'issued'", [reservation.id]);
  await connection.query(
    `INSERT INTO invoices (number, reservation_id, replaces_number, amount_cents, content, issued_on, due_on)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      await takeNumber(connection, today.slice(0, 4)), reservation.id, previous?.number ?? null, reservation.priceCents,
      JSON.stringify(content), today, getDueDate(reservation.date, today),
    ],
  );
}

/**
 * Confirm the hold of a school or a childcare group, with its invoice and the payment to receive.
 *
 * When the school asks for a support, the invoice waits for the answer of the farm, which decides the price.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the reservation.
 * holderToken (string): browser token that created the hold.
 * now (Date): current instant.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function confirmWithInvoice(
  pool: Pool, publicId: string, holderToken: string, now: Date = new Date(),
): Promise<void> {
  await withTransaction(pool, async (connection) => {
    const [rows] = await connection.query<RowDataPacket[]>(
      `SELECT r.id, r.user_id, r.price_cents, (SELECT audience FROM activities WHERE id = r.activity_id) AS audience FROM reservations r
       WHERE public_id = ? AND holder_hash = ? AND status = 'hold' AND hold_expires_at > ? AND user_id IS NOT NULL FOR UPDATE`,
      [publicId, hashToken(holderToken), now],
    );
    const reservation: RowDataPacket | undefined = rows[0];
    if (!reservation || !isInvoiced(reservation.audience)) throw new BookingError("hold_expired");

    // Without a payment, only this limit stops someone from blocking the whole calendar
    await connection.query("SELECT id FROM users WHERE id = ? FOR UPDATE", [reservation.user_id]);
    const [unpaid] = await connection.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS total FROM reservations r JOIN payments p ON p.reservation_id = r.id AND p.status = 'open'
       WHERE r.user_id = ? AND r.status = 'confirmed' AND r.date >= ?
         AND (EXISTS (SELECT 1 FROM invoices i WHERE i.reservation_id = r.id AND i.status = 'issued')
           OR EXISTS (SELECT 1 FROM school_supports s WHERE s.reservation_id = r.id AND s.status = 'requested'))`,
      [reservation.user_id, farmToday(now)],
    );
    if (unpaid[0].total >= MAX_UNPAID_BOOKINGS) throw new BookingError("too_many_unpaid");

    await connection.query("UPDATE reservations SET status = 'confirmed' WHERE id = ?", [reservation.id]);
    await connection.query(
      `INSERT INTO payments (reservation_id, mollie_id, status, amount_cents, is_test, created_at, updated_at)
       VALUES (?, NULL, 'open', ?, FALSE, ?, ?)`,
      [reservation.id, reservation.price_cents, now, now],
    );
    const [requests] = await connection.query<RowDataPacket[]>(
      "SELECT id FROM school_supports WHERE reservation_id = ? AND status = 'requested'", [reservation.id],
    );
    if (!requests[0]) await issueInvoice(connection, publicId, now);
  });
}

/**
 * Issue the invoice again after a change of the reservation, when it is still to be paid.
 *
 * Args :
 * connection (PoolConnection): transaction that locked the reservation.
 * reservationId (number): changed reservation.
 * publicId (string): public identifier of the reservation.
 * now (Date): current instant.
 *
 * Return :
 * True when a new invoice was created (Promise<boolean>)
 */
export async function refreshInvoice(
  connection: PoolConnection, reservationId: number, publicId: string, now: Date,
): Promise<boolean> {
  const invoice: Invoice | null = await getInvoice(connection, reservationId);
  const [payments] = await connection.query<RowDataPacket[]>(
    "SELECT id FROM payments WHERE reservation_id = ? AND mollie_id IS NULL AND status = 'open' FOR UPDATE", [reservationId],
  );
  if (invoice?.status !== "issued" || !payments[0]) return false;
  await issueInvoice(connection, publicId, now);
  return true;
}

/**
 * Cancel the unpaid invoice of a reservation, and the payment that was expected.
 *
 * Args :
 * connection (PoolConnection): transaction connection.
 * reservationId (number): cancelled reservation.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function cancelInvoice(connection: PoolConnection, reservationId: number): Promise<void> {
  const invoice: Invoice | null = await getInvoice(connection, reservationId);
  if (!invoice) {
    // A school that waits for the answer about its support has a payment to receive, but no invoice yet
    await connection.query(
      `UPDATE payments p JOIN school_supports s ON s.reservation_id = p.reservation_id AND s.status = 'requested'
       SET p.status = 'canceled', p.updated_at = UTC_TIMESTAMP()
       WHERE p.reservation_id = ? AND p.mollie_id IS NULL AND p.status = 'open'`,
      [reservationId],
    );
    return;
  }
  if (invoice.status !== "issued") return;
  // A paid invoice stays: its money is handled by a refund
  const [result] = await connection.query<ResultSetHeader>(
    `UPDATE payments SET status = 'canceled', updated_at = UTC_TIMESTAMP()
     WHERE reservation_id = ? AND mollie_id IS NULL AND status = 'open'`,
    [reservationId],
  );
  if (result.affectedRows > 0) await connection.query("UPDATE invoices SET status = 'cancelled' WHERE id = ?", [invoice.id]);
}
