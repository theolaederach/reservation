import type { Pool, RowDataPacket } from "mysql2/promise";
import { getReservation } from "../booking/reservations.ts";
import type { Reservation } from "../booking/reservations.ts";
import { addDays, farmToday, toInstant } from "../booking/time.ts";
import { logger } from "../logger.ts";
import type { Mail } from "../mail/mailer.ts";
import { sendOnce } from "../mail/send-once.ts";
import { buildRequestReminderMail, sendPreparation, sendStatement } from "./mails.ts";

// Days before the farm is reminded of a request
export const REQUEST_REMINDER_DAYS = 3;
// 8:00 at the farm
const STATEMENT_MINUTE = 480;

type Task = "reminder_sent_at" | "preparation_sent_at" | "statement_sent_at";

/**
 * Send what the supported visits need: one reminder to the farm, a preparation sheet that could not leave, and the
 * statement the day after the visit at 8:00. Safe to repeat.
 *
 * Args :
 * pool (Pool): database pool.
 * send (function): sends an email.
 * now (Date): current instant.
 *
 * Return :
 * The number of emails sent and failed (Promise<{ sent: number; failed: number }>)
 */
export async function sendSchoolSheets(
  pool: Pool, send: (mail: Mail) => Promise<void>, now: Date = new Date(),
): Promise<{ sent: number; failed: number }> {
  const result = { sent: 0, failed: 0 };
  const farmAddress: string | undefined = process.env.MAIL_FROM;
  if (!farmAddress) logger.warn("MAIL_FROM is not set, the farm is not reminded of the requests of the schools");
  const today: string = farmToday(now);
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT s.id, s.status, s.preparation_sent_at IS NULL AS needs_preparation, r.public_id, r.date FROM school_supports s
     JOIN reservations r ON r.id = s.reservation_id AND r.status = 'confirmed'
     WHERE (s.status = 'requested' AND s.reminder_sent_at IS NULL AND s.requested_at <= ? AND r.date >= ? AND ?)
        OR (s.status = 'accepted' AND s.preparation_sent_at IS NULL AND r.date >= ?)
        OR (s.status = 'accepted' AND s.statement_sent_at IS NULL AND r.date < ?)
     ORDER BY r.date, r.id`,
    [new Date(now.getTime() - REQUEST_REMINDER_DAYS * 86_400_000), today, Boolean(farmAddress), today, today],
  );
  for (const row of rows) {
    let task: Task = "reminder_sent_at";
    if (row.status === "accepted") task = row.date < today ? "statement_sent_at" : "preparation_sent_at";
    if (task === "statement_sent_at" && now < toInstant(addDays(row.date, 1), STATEMENT_MINUTE)) continue;
    try {
      // Read again, because the farm may change the visit while other emails leave
      const reservation: Reservation | null = await getReservation(pool, row.public_id);
      if (reservation?.status !== "confirmed" || reservation.date !== row.date || reservation.support?.status !== row.status) continue;
      await sendOnce(pool, row.id, task, async () => {
        let isSent: boolean = true;
        if (task === "reminder_sent_at") await send(buildRequestReminderMail(reservation, farmAddress!));
        else if (task === "preparation_sent_at") isSent = await sendPreparation(pool, reservation, send, now);
        else isSent = await sendStatement(pool, reservation, send, now);
        if (isSent) result.sent += 1;
      }, "school_supports");
    } catch (error) {
      result.failed += 1;
      logger.error("Email of a supported visit could not be sent", { error, publicId: row.public_id, task });
    }
  }
  return result;
}
