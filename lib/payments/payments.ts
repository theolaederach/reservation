import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getSettings } from "../booking/calendar.ts";
import { BookingError } from "../booking/errors.ts";
import { getReservation, lockForPayment, settlePayment, unlockPayment } from "../booking/reservations.ts";
import type { Reservation } from "../booking/reservations.ts";
import { formatDate, formatTime } from "../format.ts";
import { logger } from "../logger.ts";
import type { Mail } from "../mail/mailer.ts";
import { buildConfirmationMail, buildFarmMail, buildOrphanPaymentMail } from "../mail/reservation.ts";
import type { PaymentProvider, ProviderPayment } from "./mollie.ts";

type Send = (mail: Mail) => Promise<void>;

/**
 * Lock the slot, then create the payment.
 *
 * Args :
 * pool (Pool): database pool.
 * provider (PaymentProvider): payment service.
 * publicId (string): public identifier of the reservation.
 * holderToken (string): browser token that created the hold.
 * now (Date): current instant.
 *
 * Return :
 * The address of the payment page (Promise<string>)
 */
export async function startPayment(
  pool: Pool,
  provider: PaymentProvider,
  publicId: string,
  holderToken: string,
  now: Date = new Date(),
): Promise<string> {
  await lockForPayment(pool, publicId, holderToken, now);
  try {
    const reservation: Reservation | null = await getReservation(pool, publicId);
    if (!reservation) throw new BookingError("reservation_not_found");
    const payment: ProviderPayment = await provider.create({
      publicId,
      amountCents: reservation.priceCents,
      description: `${reservation.title}, ${formatDate(reservation.date)} à ${formatTime(reservation.startMinute)}`,
    });
    if (!payment.checkoutUrl) throw new Error("The payment has no checkout address");
    await pool.query(
      `INSERT INTO payments (reservation_id, mollie_id, status, checkout_url, amount_cents, is_test, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        reservation.id, payment.id, payment.status, payment.checkoutUrl, reservation.priceCents, payment.isTest, now, now,
      ],
    );
    return payment.checkoutUrl;
  } catch (error) {
    // The customer never saw a payment page, so the slot becomes a normal hold again
    await unlockPayment(pool, publicId);
    throw error;
  }
}

/**
 * Send an email once, even when several requests try at the same time.
 *
 * Args :
 * pool (Pool): database pool.
 * reservationId (number): reservation concerned by the email.
 * column (string): column that records the sending.
 * send (function): sends the email.
 *
 * Return :
 * Nothing (Promise<void>)
 */
async function sendOnce(
  pool: Pool,
  reservationId: number,
  column: "confirmation_sent_at" | "farm_notified_at",
  send: () => Promise<void>,
): Promise<void> {
  const [claimed] = await pool.query<ResultSetHeader>(
    `UPDATE reservations SET ${column} = UTC_TIMESTAMP() WHERE id = ? AND ${column} IS NULL`,
    [reservationId],
  );
  if (claimed.affectedRows === 0) return;
  try {
    await send();
  } catch (error) {
    // Give the claim back, so the next attempt can send it
    await pool.query(`UPDATE reservations SET ${column} = NULL WHERE id = ?`, [reservationId]);
    throw error;
  }
}

/**
 * Send the emails that follow a confirmation: one to the customer, one to the farm.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the reservation.
 * isTest (boolean): true when the payment was simulated.
 * send (Send): sends an email.
 *
 * Return :
 * Nothing (Promise<void>)
 */
async function sendConfirmationMails(pool: Pool, publicId: string, isTest: boolean, send: Send): Promise<void> {
  const reservation: Reservation | null = await getReservation(pool, publicId);
  if (reservation?.status !== "confirmed" || !reservation.contact) return;
  const farmAddress: string | undefined = process.env.MAIL_NOTIFY;
  if (!farmAddress) logger.warn("MAIL_NOTIFY is not set, the farm is not notified");

  const { moveNoticeHours } = await getSettings(pool);

  // One failure must not prevent the other email
  const results: PromiseSettledResult<void>[] = await Promise.allSettled([
    sendOnce(pool, reservation.id, "confirmation_sent_at", () => send(buildConfirmationMail(reservation, isTest, moveNoticeHours))),
    farmAddress
      ? sendOnce(pool, reservation.id, "farm_notified_at", () => send(buildFarmMail(reservation, farmAddress, isTest)))
      : undefined,
  ]);
  const failure = results.find((result) => result.status === "rejected");
  if (failure) throw failure.reason;
}

/**
 * Read a payment from the provider and update the reservation. Safe to repeat.
 *
 * Args :
 * pool (Pool): database pool.
 * provider (PaymentProvider): payment service.
 * providerId (string): identifier given by the provider.
 * send (Send): sends an email.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function syncPayment(pool: Pool, provider: PaymentProvider, providerId: string, send: Send): Promise<void> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT p.id, r.public_id FROM payments p JOIN reservations r ON r.id = p.reservation_id WHERE p.mollie_id = ?`,
    [providerId],
  );
  // Unknown identifiers are ignored, as Mollie recommends
  if (!rows[0]) return;
  const publicId: string = rows[0].public_id;

  const payment: ProviderPayment = await provider.get(providerId);
  const isPaid: boolean = payment.status === "paid";
  if (isPaid || ["failed", "canceled", "expired"].includes(payment.status)) {
    await settlePayment(pool, publicId, isPaid);
  }
  const [updated] = await pool.query<ResultSetHeader>(
    "UPDATE payments SET status = ?, refunded_cents = ?, updated_at = UTC_TIMESTAMP() WHERE id = ? AND status <> ?",
    [payment.status, payment.refundedCents, rows[0].id, payment.status],
  );
  if (updated.affectedRows === 0) {
    await pool.query("UPDATE payments SET refunded_cents = ? WHERE id = ?", [payment.refundedCents, rows[0].id]);
  }
  if (!isPaid) return;

  const reservation: Reservation | null = await getReservation(pool, publicId);
  if (reservation?.status === "released") {
    // Should not happen: the slot was freed but the money arrived
    logger.error("Payment received for a released reservation", { publicId, providerId });
    const farmAddress: string | undefined = process.env.MAIL_NOTIFY;
    if (farmAddress) {
      await sendOnce(pool, reservation.id, "farm_notified_at", () => send(buildOrphanPaymentMail(reservation, farmAddress)));
    }
    return;
  }
  await sendConfirmationMails(pool, publicId, payment.isTest, send);
}

/**
 * Catch up on what a lost webhook or a crash left unfinished.
 *
 * Args :
 * pool (Pool): database pool.
 * provider (PaymentProvider): payment service.
 * send (Send): sends an email.
 * now (Date): current instant.
 *
 * Return :
 * The number of payments checked and failed, and of slots freed (Promise<{ checked: number; failed: number; freed: number }>)
 */
export async function processPendingPayments(
  pool: Pool,
  provider: PaymentProvider,
  send: Send,
  now: Date = new Date(),
): Promise<{ checked: number; failed: number; freed: number }> {
  // The server stopped between locking the slot and creating the payment
  const [freed] = await pool.query<ResultSetHeader>(
    `UPDATE reservations r LEFT JOIN payments p ON p.reservation_id = r.id SET r.status = 'released'
     WHERE r.status = 'awaiting_payment' AND r.hold_expires_at <= ? AND p.id IS NULL`,
    [now],
  );
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT p.mollie_id FROM payments p JOIN reservations r ON r.id = p.reservation_id
     WHERE p.mollie_id IS NOT NULL
       AND (r.status = 'awaiting_payment'
         OR (r.status = 'confirmed' AND p.status = 'paid' AND (r.confirmation_sent_at IS NULL OR (? AND r.farm_notified_at IS NULL))))`,
    [Boolean(process.env.MAIL_NOTIFY)],
  );
  let failed: number = 0;
  for (const row of rows) {
    try {
      await syncPayment(pool, provider, row.mollie_id, send);
    } catch (error) {
      failed += 1;
      logger.error("Pending payment could not be processed", { error, providerId: row.mollie_id });
    }
  }
  return { checked: rows.length, failed, freed: freed.affectedRows };
}
