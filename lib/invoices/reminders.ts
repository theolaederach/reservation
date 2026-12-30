import type { Pool, RowDataPacket } from "mysql2/promise";
import { getReservation } from "../booking/reservations.ts";
import type { Reservation } from "../booking/reservations.ts";
import { addDays, farmToday } from "../booking/time.ts";
import { logger } from "../logger.ts";
import { buildOverdueMail } from "../mail/invoice.ts";
import type { Mail } from "../mail/mailer.ts";
import { sendOnce } from "../mail/send-once.ts";
import { getInvoice } from "./invoices.ts";
import type { Invoice } from "./invoices.ts";
import { prepareInvoiceMail } from "./mails.ts";

export const REMINDER_DAYS = 10;

/**
 * Follow the overdue invoices: the farm is told first, then the customer gets one reminder. Safe to repeat.
 *
 * The site cannot see bank transfers, so the farm has 10 days to mark an invoice as paid.
 *
 * Args :
 * pool (Pool): database pool.
 * send (function): sends an email.
 * now (Date): current instant.
 *
 * Return :
 * The number of emails sent and failed (Promise<{ sent: number; failed: number }>)
 */
export async function sendInvoiceReminders(
  pool: Pool, send: (mail: Mail) => Promise<void>, now: Date = new Date(),
): Promise<{ sent: number; failed: number }> {
  const result = { sent: 0, failed: 0 };
  const farmAddress: string | undefined = process.env.MAIL_FROM;
  if (!farmAddress) {
    logger.warn("MAIL_FROM is not set, overdue invoices are not followed");
    return result;
  }
  // A visit without a date is not over, so its invoice waits
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT i.id, r.public_id, i.farm_alerted_at IS NULL AS is_new FROM invoices i
     JOIN reservations r ON r.id = i.reservation_id JOIN payments p ON p.reservation_id = r.id AND p.status = 'open'
     WHERE i.status = 'issued' AND r.status IN ('confirmed', 'cancelled') AND i.due_on < ?
       AND (i.farm_alerted_at IS NULL
         OR (i.reminder_sent_at IS NULL AND r.contact_email IS NOT NULL AND i.farm_alerted_at <= ? AND i.due_on < ?))
     ORDER BY i.id`,
    [farmToday(now), new Date(now.getTime() - REMINDER_DAYS * 86_400_000), addDays(farmToday(now), -REMINDER_DAYS)],
  );
  for (const row of rows) {
    try {
      // Read again, because the farm may correct the invoice while other emails leave
      const reservation: Reservation | null = await getReservation(pool, row.public_id);
      const invoice: Invoice | null = reservation && await getInvoice(pool, reservation.id);
      if (!reservation || invoice?.id !== row.id || invoice?.status !== "issued") continue;
      await sendOnce(pool, row.id, row.is_new ? "farm_alerted_at" : "reminder_sent_at", async () => {
        await send(row.is_new
          ? buildOverdueMail(reservation, invoice, farmAddress, REMINDER_DAYS)
          : await prepareInvoiceMail(reservation, invoice, true));
        result.sent += 1;
      }, "invoices");
    } catch (error) {
      result.failed += 1;
      logger.error("Invoice reminder could not be sent", { error, publicId: row.public_id });
    }
  }
  return result;
}
