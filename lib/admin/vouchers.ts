import { randomUUID } from "node:crypto";
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { Queryable } from "../booking/calendar.ts";
import { isInvoiced } from "../booking/groups.ts";
import { getQuotes } from "../booking/pricing.ts";
import type { Party } from "../booking/pricing.ts";
import { getRates } from "../booking/reservations.ts";
import { farmToday, isValidDate } from "../booking/time.ts";
import { withTransaction } from "../db/pool.ts";
import type { PaymentProvider } from "../payments/mollie.ts";
import { createVoucherCode } from "../vouchers/codes.ts";
import { getVoucherState, selectVouchers } from "../vouchers/lookup.ts";
import type { Voucher, VoucherState } from "../vouchers/lookup.ts";
import { getVoucherExpiry } from "../vouchers/purchase.ts";
import { AdminError } from "./forms.ts";
import { PAYMENT_COLUMNS, refundPayment, toPayment } from "./reservations.ts";
import type { Payment } from "./reservations.ts";

export type VoucherView = "valid" | "used" | "expired" | "disabled";

const MAX_LINES = 200;

export type ManualVoucher = {
  // Null for a discount in CHF
  formula: { activityId: number; durationMinutes: number; party: Party } | null;
  // Null for the usual price of the formula
  valueCents: number | null;
  isGift: boolean;
  name: string;
  email: string;
  phone: string;
  recipientMessage: string;
  farmNote: string;
  // Null for the usual validity
  expiresOn: string | null;
};

/**
 * List paid vouchers for the panel, latest first.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * view (VoucherView): group of vouchers to show.
 * search (string): code, name or email, which searches every group when set.
 * now (Date): current instant.
 *
 * Return :
 * At most 200 vouchers (Promise<Voucher[]>)
 */
export async function listVouchers(
  db: Queryable, view: VoucherView, search: string = "", now: Date = new Date(),
): Promise<Voucher[]> {
  if (search) {
    // Escape the wildcards, so they are searched as plain characters
    const pattern: string = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
    return selectVouchers(
      db,
      `v.status = 'active' AND (v.code LIKE ? OR v.contact_name LIKE ? OR v.contact_email LIKE ?) ORDER BY v.id DESC LIMIT ${MAX_LINES}`,
      [pattern, pattern, pattern], now,
    );
  }
  const today: string = farmToday(now);
  // Same rules as getVoucherState. A voucher being used right now stays with the valid ones
  const isUsed: string = "COALESCE(u.status IN ('confirmed', 'to_reschedule', 'cancelled'), FALSE)";
  const views: Record<VoucherView, [string, unknown[]]> = {
    valid: [`NOT ${isUsed} AND v.disabled_at IS NULL AND v.expires_on >= ?`, [today]],
    used: [isUsed, []],
    expired: [`NOT ${isUsed} AND v.disabled_at IS NULL AND v.expires_on < ?`, [today]],
    disabled: [`NOT ${isUsed} AND v.disabled_at IS NOT NULL`, []],
  };
  const [condition, values] = views[view];
  return selectVouchers(db, `v.status = 'active' AND ${condition} ORDER BY v.id DESC LIMIT ${MAX_LINES}`, values, now);
}

/**
 * Read the payment of a voucher.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * voucherId (number): voucher to read.
 *
 * Return :
 * The payment, or null for a gift (Promise<Payment | null>)
 */
export async function getVoucherPayment(db: Queryable, voucherId: number): Promise<Payment | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${PAYMENT_COLUMNS} FROM payments p WHERE p.voucher_id = ? ORDER BY p.id DESC LIMIT 1`, [voucherId],
  );
  return rows[0] ? toPayment(rows[0]) : null;
}

/**
 * Check the last day of a voucher.
 *
 * Args :
 * date (string): date as "YYYY-MM-DD".
 * now (Date): current instant.
 *
 * Return :
 * Nothing, an unusable date throws an AdminError (void)
 */
function checkExpiry(date: string, now: Date): void {
  if (!isValidDate(date) || date < farmToday(now)) throw new AdminError("Indiquez une échéance à venir.");
}

/**
 * Create a voucher in the panel. It can be used at once.
 *
 * Args :
 * pool (Pool): database pool.
 * voucher (ManualVoucher): details typed by the admin.
 * now (Date): current instant.
 *
 * Return :
 * The public identifier of the voucher (Promise<string>)
 */
export async function createVoucher(pool: Pool, voucher: ManualVoucher, now: Date = new Date()): Promise<string> {
  const { formula, name, email, phone } = voucher;
  const expiresOn: string = voucher.expiresOn ?? getVoucherExpiry(now);
  checkExpiry(expiresOn, now);
  return withTransaction(pool, async (connection) => {
    const [activities] = await connection.query<RowDataPacket[]>("SELECT audience FROM activities WHERE id = ?", [formula?.activityId ?? null]);
    if (activities[0] && isInvoiced(activities[0].audience)) throw new AdminError("Les bons ne sont pas valables pour les écoles et les garderies.");
    // The formula must exist, otherwise the customer could not book it online
    const usualCents: number | undefined = formula
      ? getQuotes(await getRates(connection, formula.activityId), formula.party)
          .find((quote) => quote.durationMinutes === formula.durationMinutes)?.priceCents
      : undefined;
    if (formula && usualCents === undefined) {
      throw new AdminError("Aucun tarif ne correspond à cette activité, ce groupe et cette durée.");
    }
    const valueCents: number | undefined = voucher.valueCents ?? usualCents;
    if (!valueCents) throw new AdminError("Indiquez un montant supérieur à 0.");

    let userId: number | null = null;
    if (email) {
      // Existing details stay: the customer typed them, and only a code gives access to the account
      const [user] = await connection.query<ResultSetHeader>(
        `INSERT INTO users (email, name, phone, created_at) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
        [email, name, phone || null, now],
      );
      userId = user.insertId;
    }
    const publicId: string = randomUUID();
    const party: Party = formula?.party ?? { babies: 0, children: 0, juniors: 0, teens: 0, adults: 0 };
    const [inserted] = await connection.query<ResultSetHeader>(
      `INSERT INTO vouchers
         (public_id, code, kind, status, origin, value_cents, activity_id, duration_minutes, babies, children, juniors, teens,
          adults, user_id, contact_name, contact_email, contact_phone, recipient_message, farm_note, expires_on, created_at)
       VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        publicId, createVoucherCode(), formula ? "activity" : "discount", voucher.isGift ? "gift" : "on_site", valueCents,
        formula?.activityId ?? null, formula?.durationMinutes ?? null, party.babies, party.children, party.juniors,
        party.teens, party.adults, userId, name || null, email || null, phone || null, voucher.recipientMessage || null,
        voucher.farmNote || null, expiresOn, now,
      ],
    );
    if (!voucher.isGift) {
      await connection.query(
        `INSERT INTO payments (voucher_id, mollie_id, status, amount_cents, is_test, created_at, updated_at)
         VALUES (?, NULL, 'paid', ?, FALSE, ?, ?)`,
        [inserted.insertId, valueCents, now, now],
      );
    }
    return publicId;
  });
}

/**
 * Change the end date and the texts of a voucher.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the voucher.
 * changes (object): last day, message and note.
 * now (Date): current instant.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function updateVoucher(
  pool: Pool, publicId: string, changes: { expiresOn: string; recipientMessage: string; farmNote: string }, now: Date = new Date(),
): Promise<void> {
  await withTransaction(pool, async (connection) => {
    const voucher: Voucher = await lockVoucher(connection, publicId, now);
    // The texts of an expired voucher can change without extending it
    if (changes.expiresOn !== voucher.expiresOn) checkExpiry(changes.expiresOn, now);
    await connection.query("UPDATE vouchers SET expires_on = ?, recipient_message = ?, farm_note = ? WHERE id = ?", [
      changes.expiresOn, changes.recipientMessage || null, changes.farmNote || null, voucher.id,
    ]);
  });
}

/**
 * Lock a paid voucher, then read it.
 *
 * Args :
 * connection (PoolConnection): transaction connection.
 * publicId (string): public identifier of the voucher.
 * now (Date): current instant.
 *
 * Return :
 * The voucher (Promise<Voucher>)
 */
async function lockVoucher(connection: PoolConnection, publicId: string, now: Date): Promise<Voucher> {
  await connection.query("SELECT id FROM vouchers WHERE public_id = ? FOR UPDATE", [publicId]);
  const [voucher] = await selectVouchers(connection, "v.public_id = ? AND v.status = 'active'", [publicId], now);
  if (!voucher) throw new AdminError("Ce bon n'existe pas ou n'est pas payé.");
  return voucher;
}

/**
 * Refuse to change a voucher that a reservation needs.
 *
 * Args :
 * voucher (Voucher): locked voucher.
 * now (Date): current instant.
 *
 * Return :
 * Nothing, an AdminError explains a refusal (void)
 */
function checkUnused(voucher: Voucher, now: Date): void {
  const state: VoucherState = getVoucherState(voucher, now);
  if (state === "used") throw new AdminError("Ce bon est déjà utilisé par une réservation.");
  if (state === "in_use") throw new AdminError("Un client est en train d'utiliser ce bon. Réessayez dans quelques minutes.");
}

/**
 * Block a voucher, or make it work again.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the voucher.
 * isDisabled (boolean): true to block it.
 * now (Date): current instant.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function setVoucherDisabled(
  pool: Pool, publicId: string, isDisabled: boolean, now: Date = new Date(),
): Promise<void> {
  await withTransaction(pool, async (connection) => {
    const voucher: Voucher = await lockVoucher(connection, publicId, now);
    checkUnused(voucher, now);
    if (!isDisabled && ((await getVoucherPayment(connection, voucher.id))?.refundedCents ?? 0) > 0) {
      throw new AdminError("Ce bon a été remboursé, il ne peut plus être réactivé.");
    }
    await connection.query("UPDATE vouchers SET disabled_at = ? WHERE id = ?", [isDisabled ? now : null, voucher.id]);
  });
}

/**
 * Refund an unused voucher completely. It is blocked first, so nobody can use it meanwhile.
 *
 * Args :
 * pool (Pool): database pool.
 * provider (PaymentProvider): payment service.
 * publicId (string): public identifier of the voucher.
 * now (Date): current instant.
 *
 * Return :
 * The refunded amount in centimes (Promise<number>)
 */
export async function refundVoucher(
  pool: Pool, provider: PaymentProvider, publicId: string, now: Date = new Date(),
): Promise<number> {
  const { voucher, payment } = await withTransaction(pool, async (connection) => {
    const locked: Voucher = await lockVoucher(connection, publicId, now);
    checkUnused(locked, now);
    const paid: Payment | null = await getVoucherPayment(connection, locked.id);
    if (paid?.status !== "paid" || paid.refundedCents >= paid.amountCents) throw new AdminError("Rien ne peut être remboursé.");
    await connection.query("UPDATE vouchers SET disabled_at = COALESCE(disabled_at, ?) WHERE id = ?", [now, locked.id]);
    return { voucher: locked, payment: paid };
  });
  const amountCents: number = payment.amountCents - payment.refundedCents;
  const result = await refundPayment(pool, provider, payment, amountCents);
  if (result === "done") return amountCents;
  if (result === "refused") {
    // Mollie certainly did nothing, so the customer keeps a working voucher
    if (!voucher.isDisabled) await pool.query("UPDATE vouchers SET disabled_at = NULL WHERE id = ?", [voucher.id]);
    throw new AdminError("Mollie a refusé le remboursement. Vérifiez le solde et le paiement dans Mollie.");
  }
  if (result === "invalid_amount") throw new AdminError("Ce bon vient d'être remboursé. Rechargez la page.");
  throw new AdminError(
    "Mollie n'a pas répondu clairement. Le bon reste désactivé : vérifiez dans Mollie si le remboursement existe avant de réessayer.",
  );
}
