import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { withLock } from "../db/lock.ts";
import { logger } from "../logger.ts";
import type { Mail } from "../mail/mailer.ts";
import { buildNewsletterMail } from "../mail/newsletter.ts";
import { getNewsletter, MAX_ATTEMPTS } from "./newsletters.ts";
import type { Newsletter } from "./newsletters.ts";

export const DEFAULT_DAILY_LIMIT = 100;
const BATCH_SIZE = 25;
// Several failures in a row mean that the mail server is down, not that the addresses are wrong
const MAX_FAILURES_IN_A_ROW = 3;

/**
 * Read how many newsletter emails may leave in 24 hours.
 *
 * The mailbox has one limit for all its emails, so the rest stays free for confirmations and login codes.
 *
 * Args :
 * env (object): environment variables.
 *
 * Return :
 * The limit (number)
 */
export function readDailyLimit(env: Record<string, string | undefined>): number {
  const text: string | undefined = env.NEWSLETTER_DAILY_LIMIT;
  if (!text) return DEFAULT_DAILY_LIMIT;
  if (/^\d{1,6}$/.test(text)) return Number(text);
  logger.warn("NEWSLETTER_DAILY_LIMIT is not a whole number, the default applies", { limit: DEFAULT_DAILY_LIMIT });
  return DEFAULT_DAILY_LIMIT;
}

/**
 * Send the next emails of the queued newsletters. Safe to repeat, even in parallel.
 *
 * Args :
 * pool (Pool): database pool.
 * send (function): sends an email.
 * dailyLimit (number): most newsletter emails in 24 hours.
 * now (Date): current instant.
 *
 * Return :
 * The number of emails sent and failed (Promise<{ sent: number; failed: number }>)
 */
export async function sendNewsletters(
  pool: Pool, send: (mail: Mail) => Promise<void>, dailyLimit: number, now: Date = new Date(),
): Promise<{ sent: number; failed: number }> {
  const result: { sent: number; failed: number } = { sent: 0, failed: 0 };
  // One run at a time, so two runs cannot exceed the limit together
  await withLock(pool, "newsletter", async () => {
    // Someone who left the list no longer waits for an email
    await pool.query(
      `DELETE d FROM newsletter_deliveries d JOIN users u ON u.id = d.user_id
       WHERE u.newsletter_opt_in_at IS NULL AND d.sent_at IS NULL AND d.claimed_at IS NULL`,
    );
    const [used] = await pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM newsletter_deliveries WHERE claimed_at > ?", [new Date(now.getTime() - 86_400_000)],
    );
    const count: number = Math.min(BATCH_SIZE, dailyLimit - used[0].total);
    if (count <= 0) return;
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT d.newsletter_id, d.user_id, u.email FROM newsletter_deliveries d
       JOIN newsletters n ON n.id = d.newsletter_id JOIN users u ON u.id = d.user_id
       WHERE d.sent_at IS NULL AND d.claimed_at IS NULL AND d.attempts < ?
       ORDER BY n.queued_at, n.id, d.attempts, d.user_id LIMIT ?`,
      [MAX_ATTEMPTS, count],
    );

    const newsletters: Map<number, Newsletter | null> = new Map();
    let failuresInARow: number = 0;
    for (const row of rows) {
      const { newsletter_id: newsletterId, user_id: userId } = row;
      if (!newsletters.has(newsletterId)) newsletters.set(newsletterId, await getNewsletter(pool, newsletterId));
      const newsletter: Newsletter | null = newsletters.get(newsletterId) ?? null;
      if (!newsletter) continue;
      // Claim first: after a crash, a missing email is better than a second one.
      // The subscription is checked again, because it may end while other emails leave
      const [claimed] = await pool.query<ResultSetHeader>(
        `UPDATE newsletter_deliveries d JOIN users u ON u.id = d.user_id SET d.claimed_at = ?, d.attempts = d.attempts + 1
         WHERE d.newsletter_id = ? AND d.user_id = ? AND d.sent_at IS NULL AND d.claimed_at IS NULL
           AND u.newsletter_opt_in_at IS NOT NULL`,
        [now, newsletterId, userId],
      );
      if (claimed.affectedRows === 0) continue;
      try {
        await send(buildNewsletterMail(newsletter, row.email, userId));
      } catch (error) {
        result.failed += 1;
        failuresInARow += 1;
        logger.error("Newsletter could not be sent", { error, newsletterId, userId });
        // Give the claim back, so the next run can try again
        await pool.query("UPDATE newsletter_deliveries SET claimed_at = NULL WHERE newsletter_id = ? AND user_id = ?", [
          newsletterId, userId,
        ]);
        if (failuresInARow >= MAX_FAILURES_IN_A_ROW) break;
        continue;
      }
      failuresInARow = 0;
      result.sent += 1;
      await pool.query("UPDATE newsletter_deliveries SET sent_at = ? WHERE newsletter_id = ? AND user_id = ?", [
        now, newsletterId, userId,
      ]);
    }
  });
  return result;
}
