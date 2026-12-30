import { randomUUID } from "node:crypto";
import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { hashToken } from "../auth/tokens.ts";
import type { Queryable } from "../booking/calendar.ts";
import type { ContactFields } from "../booking/contact.ts";
import { hasEnoughAdults } from "../booking/adults.ts";
import { BookingError } from "../booking/errors.ts";
import { getQuotes, isPartyAllowed } from "../booking/pricing.ts";
import type { Party, Quote } from "../booking/pricing.ts";
import { getRates, toAdultRule, toExcludedAges, upsertCustomer } from "../booking/reservations.ts";
import { farmToday } from "../booking/time.ts";
import { withTransaction } from "../db/pool.ts";
import { createVoucherCode } from "./codes.ts";
import { selectVouchers } from "./lookup.ts";
import type { Voucher } from "./lookup.ts";

export const VALIDITY_YEARS = 2;
export const MAX_MESSAGE_LENGTH = 300;
const DRAFT_MINUTES = 60;

export type DraftRequest = {
  slug: string;
  durationMinutes: number;
  party: Party;
  recipientMessage: string;
  holderToken: string;
};

/**
 * Compute the last day of a voucher created now.
 *
 * Args :
 * now (Date): current instant.
 *
 * Return :
 * The date as "YYYY-MM-DD" (string)
 */
export function getVoucherExpiry(now: Date): string {
  const limit = new Date(`${farmToday(now)}T00:00:00Z`);
  limit.setUTCFullYear(limit.getUTCFullYear() + VALIDITY_YEARS);
  return limit.toISOString().slice(0, 10);
}

/**
 * Start the purchase of a voucher. A browser prepares one voucher at a time.
 *
 * Args :
 * pool (Pool): database pool.
 * request (DraftRequest): chosen activity, duration, group and message.
 * now (Date): current instant.
 *
 * Return :
 * The public identifier of the voucher (Promise<string>)
 */
export async function createDraft(pool: Pool, request: DraftRequest, now: Date = new Date()): Promise<string> {
  const { party, recipientMessage, holderToken, durationMinutes } = request;
  if (holderToken.length < 32 || recipientMessage.length > MAX_MESSAGE_LENGTH) throw new BookingError("invalid_request");
  return withTransaction(pool, async (connection) => {
    const [activities] = await connection.query<RowDataPacket[]>(
      "SELECT id, excluded_ages, children_per_adult, guided_children FROM activities WHERE slug = ? AND is_active AND audience = 'public'", [request.slug],
    );
    if (!activities[0]) throw new BookingError("activity_not_found");
    // The price always comes from the database, never from the browser
    const quote: Quote | undefined = getQuotes(await getRates(connection, activities[0].id), party)
      .find((item) => item.durationMinutes === durationMinutes);
    if (!quote || !isPartyAllowed(party, toExcludedAges(activities[0]))) throw new BookingError("invalid_request");

    if (!hasEnoughAdults(party, toAdultRule(activities[0]))) throw new BookingError("adults_missing");

    const holderHash: string = hashToken(holderToken);
    // A draft never reached the payment page, so nothing is lost
    await connection.query("DELETE FROM vouchers WHERE holder_hash = ? AND status = 'draft'", [holderHash]);
    const publicId: string = randomUUID();
    await connection.query(
      `INSERT INTO vouchers
         (public_id, kind, status, origin, value_cents, activity_id, duration_minutes, babies, children, juniors, teens, adults,
          recipient_message, holder_hash, draft_expires_at, created_at)
       VALUES (?, 'activity', 'draft', 'online', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        publicId, quote.priceCents, activities[0].id, durationMinutes, party.babies, party.children, party.juniors,
        party.teens, party.adults, recipientMessage || null, holderHash, new Date(now.getTime() + DRAFT_MINUTES * 60_000), now,
      ],
    );
    return publicId;
  });
}

/**
 * Read the voucher that this browser is preparing.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * holderToken (string): secret token of the browser.
 * now (Date): current instant.
 *
 * Return :
 * The voucher, or null when there is none or it took too long (Promise<Voucher | null>)
 */
export async function getActiveDraft(db: Queryable, holderToken: string, now: Date = new Date()): Promise<Voucher | null> {
  const drafts: Voucher[] = await selectVouchers(
    db, "v.holder_hash = ? AND v.status = 'draft' AND v.draft_expires_at > ? ORDER BY v.id DESC LIMIT 1",
    [hashToken(holderToken), now], now,
  );
  return drafts[0] ?? null;
}

/**
 * Give up the voucher that this browser is preparing.
 *
 * Args :
 * pool (Pool): database pool.
 * holderToken (string): secret token of the browser.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function deleteDraft(pool: Pool, holderToken: string): Promise<void> {
  await pool.query("DELETE FROM vouchers WHERE holder_hash = ? AND status = 'draft'", [hashToken(holderToken)]);
}

/**
 * Save the details of the buyer, who has just accepted the terms. The comment becomes the note for the farm.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the voucher.
 * holderToken (string): browser token that created the draft.
 * contact (ContactFields): normalised and validated details.
 * wantsNewsletter (boolean): true when the optional box was ticked.
 * now (Date): current instant.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveBuyer(
  pool: Pool, publicId: string, holderToken: string, contact: ContactFields, wantsNewsletter: boolean, now: Date = new Date(),
): Promise<void> {
  // Changing the details cancels a previous verification
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE vouchers
     SET contact_name = ?, contact_email = ?, contact_phone = ?, farm_note = ?, wants_newsletter = ?,
         terms_accepted_at = ?, user_id = NULL
     WHERE public_id = ? AND holder_hash = ? AND status = 'draft' AND draft_expires_at > ?`,
    [
      contact.name, contact.email, contact.phone, contact.comment || null, wantsNewsletter, now,
      publicId, hashToken(holderToken), now,
    ],
  );
  if (result.affectedRows === 0) throw new BookingError("hold_expired");
}

/**
 * Link a draft to the customer who proved they own its email.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the voucher.
 * holderToken (string): browser token that created the draft.
 * verifiedEmail (string): address that was just verified.
 * now (Date): current instant.
 *
 * Return :
 * The customer's identifier (Promise<number>)
 */
export async function attachBuyer(
  pool: Pool, publicId: string, holderToken: string, verifiedEmail: string, now: Date = new Date(),
): Promise<number> {
  return withTransaction(pool, async (connection) => {
    // The address must still be the verified one, another tab may have changed it
    const [rows] = await connection.query<RowDataPacket[]>(
      `SELECT * FROM vouchers
       WHERE public_id = ? AND holder_hash = ? AND contact_email = ? AND status = 'draft' AND draft_expires_at > ?
       FOR UPDATE`,
      [publicId, hashToken(holderToken), verifiedEmail, now],
    );
    if (!rows[0]) throw new BookingError("hold_expired");
    const userId: number = await upsertCustomer(connection, rows[0], now);
    await connection.query("UPDATE vouchers SET user_id = ? WHERE id = ?", [userId, rows[0].id]);
    return userId;
  });
}

/**
 * Freeze a draft just before its payment is created.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the voucher.
 * holderToken (string): browser token that created the draft.
 * now (Date): current instant.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function lockDraftForPayment(
  pool: Pool, publicId: string, holderToken: string, now: Date = new Date(),
): Promise<void> {
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE vouchers SET status = 'awaiting_payment'
     WHERE public_id = ? AND holder_hash = ? AND status = 'draft' AND draft_expires_at > ? AND user_id IS NOT NULL`,
    [publicId, hashToken(holderToken), now],
  );
  if (result.affectedRows === 0) throw new BookingError("hold_expired");
}

/**
 * Turn a frozen voucher back into a draft when the payment could not be created.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the voucher.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function unlockDraft(pool: Pool, publicId: string): Promise<void> {
  await pool.query("UPDATE vouchers SET status = 'draft' WHERE public_id = ? AND status = 'awaiting_payment'", [publicId]);
}

/**
 * Apply the final payment result: a paid voucher gets its code. Repeated calls have no further effect.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the voucher.
 * isPaid (boolean): true when paid, false when failed, cancelled or expired.
 * now (Date): current instant.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function settleVoucher(pool: Pool, publicId: string, isPaid: boolean, now: Date = new Date()): Promise<void> {
  if (!isPaid) {
    await pool.query("UPDATE vouchers SET status = 'released' WHERE public_id = ? AND status = 'awaiting_payment'", [publicId]);
    return;
  }
  // No slot depends on a voucher, so money that arrives late still gives a valid one
  await pool.query(
    `UPDATE vouchers SET status = 'active', code = ?, expires_on = ?
     WHERE public_id = ? AND status IN ('awaiting_payment', 'released')`,
    [createVoucherCode(), getVoucherExpiry(now), publicId],
  );
}

/**
 * List the vouchers of a customer, latest first.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * userId (number): signed-in customer.
 *
 * Return :
 * The vouchers, without abandoned ones (Promise<Voucher[]>)
 */
export async function listCustomerVouchers(db: Queryable, userId: number): Promise<Voucher[]> {
  return selectVouchers(db, "v.user_id = ? AND v.status IN ('awaiting_payment', 'active') ORDER BY v.id DESC", [userId]);
}
