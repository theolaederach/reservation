import type { Pool, RowDataPacket } from "mysql2/promise";
import { logger } from "../logger.ts";
import type { Mail } from "../mail/mailer.ts";
import { buildReminderMail } from "../mail/reservation.ts";
import { sendOnce } from "../mail/send-once.ts";
import { attachTicket } from "../tickets/mail.ts";
import { getSettings } from "./calendar.ts";
import type { Settings } from "./calendar.ts";
import { getMoveRefusal, getReservation, REMINDER_HOURS } from "./reservations.ts";
import type { Reservation } from "./reservations.ts";
import { farmToday, toInstant } from "./time.ts";

/**
 * Remind customers of their activity 48 hours before. Safe to repeat.
 *
 * Args :
 * pool (Pool): database pool.
 * send (function): sends an email.
 * now (Date): current instant.
 *
 * Return :
 * The number of reminders sent and failed (Promise<{ sent: number; failed: number }>)
 */
export async function sendReminders(
  pool: Pool, send: (mail: Mail) => Promise<void>, now: Date = new Date(),
): Promise<{ sent: number; failed: number }> {
  const windowMs: number = REMINDER_HOURS * 3_600_000;
  const settings: Settings = await getSettings(pool);
  // Dates are local, so this only narrows the search: exact instants are compared below
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT r.public_id, r.date, r.start_minute, r.created_at,
       EXISTS (SELECT 1 FROM payments p WHERE p.reservation_id = r.id AND p.mollie_id IS NULL AND p.status = 'open') AS is_due,
       EXISTS (SELECT 1 FROM payments p WHERE (p.reservation_id = r.id OR p.voucher_id = r.voucher_id) AND p.status = 'paid' AND p.is_test) AS is_test
     FROM reservations r
     WHERE r.status = 'confirmed' AND r.reminder_sent_at IS NULL AND r.contact_email IS NOT NULL
       AND r.arrived_at IS NULL AND r.date BETWEEN ? AND ?`,
    [farmToday(now), farmToday(new Date(now.getTime() + windowMs))],
  );
  let sent: number = 0;
  let failed: number = 0;
  for (const row of rows) {
    const start: number = toInstant(row.date, row.start_minute).getTime();
    const isInWindow: boolean = start > now.getTime() && start - now.getTime() <= windowMs;
    // The database returns UTC dates as text, without a time zone
    const bookedAt: number = Date.parse(`${row.created_at.replace(" ", "T")}Z`);
    // The confirmation of a late booking is recent enough
    const isLateBooking: boolean = start - bookedAt <= windowMs;
    if (!isInWindow || isLateBooking) continue;
    try {
      // Read again, because the reservation may change while other emails leave
      const reservation: Reservation | null = await getReservation(pool, row.public_id);
      if (reservation?.status !== "confirmed" || reservation.date !== row.date || reservation.startMinute !== row.start_minute) {
        continue;
      }
      const moveNoticeHours: number | null =
        getMoveRefusal(reservation, settings, now) === null ? settings.moveNoticeHours : null;
      await sendOnce(pool, reservation.id, "reminder_sent_at", async () => {
        await send(await attachTicket(pool, buildReminderMail(reservation, Boolean(row.is_test), Boolean(row.is_due), moveNoticeHours), reservation));
        sent += 1;
      });
    } catch (error) {
      failed += 1;
      logger.error("Reminder could not be sent", { error, publicId: row.public_id });
    }
  }
  return { sent, failed };
}
