import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getSettings } from "../booking/calendar.ts";
import { BookingError } from "../booking/errors.ts";
import {
  confirmWithoutPayment, getDueCents, getReservation, lockForPayment, settlePayment, unlockPayment,
} from "../booking/reservations.ts";
import type { Reservation } from "../booking/reservations.ts";
import { formatDate, formatTime } from "../format.ts";
import { confirmWithInvoice } from "../invoices/invoices.ts";
import { prepareGroupConfirmation } from "../invoices/mails.ts";
import { logger } from "../logger.ts";
import type { Mail } from "../mail/mailer.ts";
import { attachInvitation } from "../invitations/mail.ts";
import { buildConfirmationMail, buildFarmMail, buildOrphanPaymentMail } from "../mail/reservation.ts";
import { sendOnce } from "../mail/send-once.ts";
import { attachTicket } from "../tickets/mail.ts";
import { buildVoucherFarmMail, prepareVoucherMail } from "../mail/voucher.ts";
import { getVoucher } from "../vouchers/lookup.ts";
import type { Voucher } from "../vouchers/lookup.ts";
import { lockDraftForPayment, settleVoucher, unlockDraft } from "../vouchers/purchase.ts";
import type { PaymentProvider, PaymentRequest, ProviderPayment } from "./mollie.ts";

type Send = (mail: Mail) => Promise<void>;

type PaymentOwner = { reservationId: number } | { voucherId: number };

/**
 * Create a payment and record what it is for.
 *
 * Args :
 * pool (Pool): database pool.
 * provider (PaymentProvider): payment service.
 * request (PaymentRequest): amount, description and return page.
 * owner (PaymentOwner): reservation or voucher to pay.
 * now (Date): current instant.
 *
 * Return :
 * The address of the payment page (Promise<string>)
 */
async function createPayment(
  pool: Pool, provider: PaymentProvider, request: PaymentRequest, owner: PaymentOwner, now: Date,
): Promise<string> {
  const payment: ProviderPayment = await provider.create(request);
  if (!payment.checkoutUrl) throw new Error("The payment has no checkout address");
  await pool.query(
    `INSERT INTO payments
       (reservation_id, voucher_id, mollie_id, status, checkout_url, amount_cents, is_test, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      "reservationId" in owner ? owner.reservationId : null, "voucherId" in owner ? owner.voucherId : null,
      payment.id, payment.status, payment.checkoutUrl, request.amountCents, payment.isTest, now, now,
    ],
  );
  return payment.checkoutUrl;
}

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
    return await createPayment(pool, provider, {
      publicId,
      returnPath: `/reservation/${publicId}`,
      amountCents: getDueCents(reservation),
      description: `${reservation.title}, ${formatDate(reservation.date)} à ${formatTime(reservation.startMinute)}`,
    }, { reservationId: reservation.id }, now);
  } catch (error) {
    // The customer never saw a payment page, so the slot becomes a normal hold again
    await unlockPayment(pool, publicId);
    throw error;
  }
}

/**
 * Freeze a voucher being bought, then create its payment.
 *
 * Args :
 * pool (Pool): database pool.
 * provider (PaymentProvider): payment service.
 * publicId (string): public identifier of the voucher.
 * holderToken (string): browser token that prepared the voucher.
 * now (Date): current instant.
 *
 * Return :
 * The address of the payment page (Promise<string>)
 */
export async function startVoucherPayment(
  pool: Pool, provider: PaymentProvider, publicId: string, holderToken: string, now: Date = new Date(),
): Promise<string> {
  await lockDraftForPayment(pool, publicId, holderToken, now);
  try {
    const voucher: Voucher | null = await getVoucher(pool, publicId, now);
    if (!voucher) throw new BookingError("reservation_not_found");
    return await createPayment(pool, provider, {
      publicId, returnPath: `/bons/${publicId}`, amountCents: voucher.valueCents, description: `Bon - ${voucher.activity?.title ?? ""}`,
    }, { voucherId: voucher.id }, now);
  } catch (error) {
    await unlockDraft(pool, publicId);
    throw error;
  }
}

/**
 * Confirm a reservation entirely paid by a voucher, then send the emails.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the reservation.
 * holderToken (string): browser token that created the hold.
 * send (Send): sends an email.
 * now (Date): current instant.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function confirmWithVoucher(
  pool: Pool, publicId: string, holderToken: string, send: Send, now: Date = new Date(),
): Promise<void> {
  await confirmWithoutPayment(pool, publicId, holderToken, now);
  try {
    await sendFreeConfirmation(pool, publicId, send);
  } catch (error) {
    // The reservation is valid, the recurring task sends the missing emails
    logger.error("Confirmation could not be sent", { error, publicId });
  }
}

/**
 * Confirm the reservation of a school or a childcare group, then send the emails with the invoice.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the reservation.
 * holderToken (string): browser token that created the hold.
 * send (Send): sends an email.
 * now (Date): current instant.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function confirmGroup(
  pool: Pool, publicId: string, holderToken: string, send: Send, now: Date = new Date(),
): Promise<void> {
  await confirmWithInvoice(pool, publicId, holderToken, now);
  try {
    await sendFreeConfirmation(pool, publicId, send);
  } catch (error) {
    // The reservation is valid, the recurring task sends the missing emails
    logger.error("Confirmation could not be sent", { error, publicId });
  }
}

/**
 * Send the emails of a reservation confirmed without an online payment.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the reservation.
 * send (Send): sends an email.
 *
 * Return :
 * Nothing (Promise<void>)
 */
async function sendFreeConfirmation(pool: Pool, publicId: string, send: Send): Promise<void> {
  const reservation: Reservation | null = await getReservation(pool, publicId);
  const voucher: Voucher | null = reservation?.voucher ? await getVoucher(pool, reservation.voucher.publicId) : null;
  await sendConfirmationMails(pool, publicId, voucher?.isTest ?? false, send);
}

/**
 * Send a paid voucher to its buyer and tell the farm.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the voucher.
 * send (Send): sends an email.
 *
 * Return :
 * Nothing (Promise<void>)
 */
async function sendVoucherMails(pool: Pool, publicId: string, send: Send): Promise<void> {
  const voucher: Voucher | null = await getVoucher(pool, publicId);
  if (voucher?.status !== "active" || !voucher.contact) return;
  const farmAddress: string | undefined = process.env.MAIL_FROM;
  if (!farmAddress) logger.warn("MAIL_FROM is not set, the farm is not notified");
  await settleAll([
    sendOnce(pool, voucher.id, "confirmation_sent_at", async () => send(await prepareVoucherMail(pool, voucher)), "vouchers"),
    farmAddress
      ? sendOnce(pool, voucher.id, "farm_notified_at", () => send(buildVoucherFarmMail(voucher, farmAddress)), "vouchers")
      : undefined,
  ]);
}

/**
 * Wait for every task, so one failure does not stop the others, then report the first failure.
 *
 * Args :
 * tasks (array): started tasks.
 *
 * Return :
 * Nothing (Promise<void>)
 */
async function settleAll(tasks: (Promise<void> | undefined)[]): Promise<void> {
  const failure = (await Promise.allSettled(tasks)).find((result) => result.status === "rejected");
  if (failure) throw failure.reason;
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
  const farmAddress: string | undefined = process.env.MAIL_FROM;
  if (!farmAddress) logger.warn("MAIL_FROM is not set, the farm is not notified");

  const { moveNoticeHours } = await getSettings(pool);

  await settleAll([
    sendOnce(pool, reservation.id, "confirmation_sent_at", async () =>
      send(reservation.group
        ? await prepareGroupConfirmation(pool, reservation)
        : await attachInvitation(pool, await attachTicket(pool, buildConfirmationMail(reservation, isTest, moveNoticeHours), reservation), reservation))),
    farmAddress
      ? sendOnce(pool, reservation.id, "farm_notified_at", () => send(buildFarmMail(reservation, farmAddress, isTest)))
      : undefined,
  ]);
}

/**
 * Read a payment from the provider and update its reservation or voucher. Safe to repeat.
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
    `SELECT p.id, r.public_id, v.public_id AS voucher_public_id FROM payments p
     LEFT JOIN reservations r ON r.id = p.reservation_id LEFT JOIN vouchers v ON v.id = p.voucher_id
     WHERE p.mollie_id = ?`,
    [providerId],
  );
  // Unknown identifiers are ignored, as Mollie recommends
  if (!rows[0]) return;
  const voucherId: string | null = rows[0].voucher_public_id;
  const publicId: string = voucherId ?? rows[0].public_id;

  const payment: ProviderPayment = await provider.get(providerId);
  const isPaid: boolean = payment.status === "paid";
  if (isPaid || ["failed", "canceled", "expired"].includes(payment.status)) {
    if (voucherId) await settleVoucher(pool, publicId, isPaid);
    else await settlePayment(pool, publicId, isPaid);
  }
  const [updated] = await pool.query<ResultSetHeader>(
    "UPDATE payments SET status = ?, refunded_cents = ?, updated_at = UTC_TIMESTAMP() WHERE id = ? AND status <> ?",
    [payment.status, payment.refundedCents, rows[0].id, payment.status],
  );
  if (updated.affectedRows === 0) {
    await pool.query("UPDATE payments SET refunded_cents = ? WHERE id = ?", [payment.refundedCents, rows[0].id]);
  }
  if (!isPaid) return;
  if (voucherId) {
    // A refund made on Mollie's own site also ends the voucher
    if (payment.refundedCents > 0) {
      await pool.query("UPDATE vouchers SET disabled_at = COALESCE(disabled_at, UTC_TIMESTAMP()) WHERE public_id = ?", [publicId]);
    }
    await sendVoucherMails(pool, publicId, send);
    return;
  }

  const reservation: Reservation | null = await getReservation(pool, publicId);
  if (reservation?.status === "released") {
    // Should not happen: the slot was freed but the money arrived
    logger.error("Payment received for a released reservation", { publicId, providerId });
    const farmAddress: string | undefined = process.env.MAIL_FROM;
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
  const notifiesFarm: boolean = Boolean(process.env.MAIL_FROM);
  // The server stopped between locking the slot and creating the payment
  const [freed] = await pool.query<ResultSetHeader>(
    `UPDATE reservations r LEFT JOIN payments p ON p.reservation_id = r.id SET r.status = 'released'
     WHERE r.status = 'awaiting_payment' AND r.hold_expires_at <= ? AND p.id IS NULL`,
    [now],
  );
  await pool.query(
    `UPDATE vouchers v LEFT JOIN payments p ON p.voucher_id = v.id SET v.status = 'released'
     WHERE v.status = 'awaiting_payment' AND v.draft_expires_at <= ? AND p.id IS NULL`,
    [now],
  );
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT p.mollie_id FROM payments p JOIN reservations r ON r.id = p.reservation_id
     WHERE p.mollie_id IS NOT NULL
       AND (r.status = 'awaiting_payment'
         OR (r.status = 'confirmed' AND p.status = 'paid' AND (r.confirmation_sent_at IS NULL OR (? AND r.farm_notified_at IS NULL))))
     UNION ALL
     SELECT p.mollie_id FROM payments p JOIN vouchers v ON v.id = p.voucher_id
     WHERE p.mollie_id IS NOT NULL
       AND (v.status = 'awaiting_payment'
         OR (v.status = 'active' AND p.status = 'paid' AND (v.confirmation_sent_at IS NULL OR (? AND v.farm_notified_at IS NULL))))`,
    [notifiesFarm, notifiesFarm],
  );
  // Reservations paid by a voucher or an invoice have no online payment to read again.
  // Those typed in the panel are left out: nobody accepted the terms, and their email leaves at once.
  const [free] = await pool.query<RowDataPacket[]>(
    `SELECT r.public_id FROM reservations r
     WHERE r.status = 'confirmed'
       AND ((r.voucher_id IS NOT NULL AND r.voucher_cents = r.price_cents)
         OR (r.terms_accepted_at IS NOT NULL
           AND (EXISTS (SELECT 1 FROM invoices i WHERE i.reservation_id = r.id)
             OR EXISTS (SELECT 1 FROM school_supports s WHERE s.reservation_id = r.id))))
       AND (r.confirmation_sent_at IS NULL OR (? AND r.farm_notified_at IS NULL))`,
    [notifiesFarm],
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
  for (const row of free) {
    try {
      await sendFreeConfirmation(pool, row.public_id, send);
    } catch (error) {
      failed += 1;
      logger.error("Confirmation could not be sent", { error, publicId: row.public_id });
    }
  }
  return { checked: rows.length + free.length, failed, freed: freed.affectedRows };
}
