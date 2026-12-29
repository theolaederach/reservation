import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { hashToken } from "../auth/tokens.ts";
import type { Queryable } from "../booking/calendar.ts";
import type { Party } from "../booking/pricing.ts";
import { farmToday } from "../booking/time.ts";
import { isTestMode } from "../payments/mollie.ts";
import { normaliseVoucherCode } from "./codes.ts";

export type VoucherKind = "activity" | "discount";
export type VoucherStatus = "draft" | "awaiting_payment" | "active" | "released";
export type VoucherOrigin = "online" | "on_site" | "gift";
export type VoucherState = "unpaid" | "used" | "in_use" | "disabled" | "expired" | "valid";
export type VoucherRefusal = Exclude<VoucherState, "valid"> | "unknown" | "test";

export type Voucher = {
  id: number;
  publicId: string;
  // Null until the voucher is paid
  code: string | null;
  kind: VoucherKind;
  status: VoucherStatus;
  origin: VoucherOrigin;
  isDisabled: boolean;
  // True when it was bought with a simulated payment
  isTest: boolean;
  valueCents: number;
  activity: { id: number; slug: string; title: string; summary: string; photoUrl: string | null; isVisible: boolean } | null;
  durationMinutes: number | null;
  party: Party | null;
  userId: number | null;
  contact: { name: string; email: string; phone: string } | null;
  recipientMessage: string;
  farmNote: string;
  expiresOn: string | null;
  draftExpiresAt: Date | null;
  createdAt: Date;
  // Reservation that uses the voucher, or is about to
  usedBy: { publicId: string; status: string; holderHash: string | null } | null;
};

/**
 * Read a UTC date of the database.
 *
 * Args :
 * text (string): date as "YYYY-MM-DD hh:mm:ss".
 *
 * Return :
 * The instant (Date)
 */
function toDate(text: string): Date {
  return new Date(`${text.replace(" ", "T")}Z`);
}

/**
 * Read vouchers with their activity and the reservation that uses them.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * condition (string): SQL written in the code, never by a visitor. It may end with an order and a limit.
 * values (unknown[]): values of the condition.
 * now (Date): current instant.
 *
 * Return :
 * The vouchers (Promise<Voucher[]>)
 */
export async function selectVouchers(
  db: Queryable, condition: string, values: unknown[], now: Date = new Date(),
): Promise<Voucher[]> {
  // An expired hold, a failed payment and a returned voucher do not count as a use
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT v.*, a.slug, a.title, a.summary, a.photo_url, a.is_active, u.public_id AS used_by, u.status AS use_status, u.holder_hash AS use_holder,
       EXISTS (SELECT 1 FROM payments p WHERE p.voucher_id = v.id AND p.status = 'paid' AND p.is_test) AS is_test
     FROM vouchers v
     LEFT JOIN activities a ON a.id = v.activity_id
     LEFT JOIN reservations u ON u.id = (
       SELECT MAX(r.id) FROM reservations r
       WHERE r.voucher_id = v.id AND NOT r.voucher_returned
         AND (r.status IN ('awaiting_payment', 'confirmed', 'to_reschedule', 'cancelled')
           OR (r.status = 'hold' AND r.hold_expires_at > ?))
     )
     WHERE ${condition}`,
    [now, ...values],
  );
  return rows.map((row) => ({
    id: row.id, publicId: row.public_id, code: row.code, kind: row.kind, status: row.status, origin: row.origin,
    isDisabled: row.disabled_at !== null, isTest: Boolean(row.is_test), valueCents: row.value_cents,
    activity: row.activity_id === null
      ? null
      : { id: row.activity_id, slug: row.slug, title: row.title, summary: row.summary ?? "", photoUrl: row.photo_url, isVisible: Boolean(row.is_active) },
    durationMinutes: row.duration_minutes,
    party: row.activity_id === null
      ? null
      : { babies: row.babies, children: row.children, juniors: row.juniors, teens: row.teens, adults: row.adults },
    userId: row.user_id,
    contact: row.contact_name === null
      ? null
      : { name: row.contact_name, email: row.contact_email ?? "", phone: row.contact_phone ?? "" },
    recipientMessage: row.recipient_message ?? "", farmNote: row.farm_note ?? "", expiresOn: row.expires_on,
    draftExpiresAt: row.draft_expires_at === null ? null : toDate(row.draft_expires_at),
    createdAt: toDate(row.created_at),
    usedBy: row.used_by === null ? null : { publicId: row.used_by, status: row.use_status, holderHash: row.use_holder },
  }));
}

/**
 * Read a voucher by its public identifier.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * publicId (string): public identifier of the voucher.
 * now (Date): current instant.
 *
 * Return :
 * The voucher, or null when it does not exist (Promise<Voucher | null>)
 */
export async function getVoucher(db: Queryable, publicId: string, now: Date = new Date()): Promise<Voucher | null> {
  return (await selectVouchers(db, "v.public_id = ?", [publicId], now))[0] ?? null;
}

/**
 * Describe the state of a voucher.
 *
 * Args :
 * voucher (Voucher): voucher to describe.
 * now (Date): current instant.
 *
 * Return :
 * The state, "valid" when it can be used (VoucherState)
 */
export function getVoucherState(voucher: Voucher, now: Date = new Date()): VoucherState {
  if (voucher.status !== "active") return "unpaid";
  if (voucher.usedBy) return ["hold", "awaiting_payment"].includes(voucher.usedBy.status) ? "in_use" : "used";
  if (voucher.isDisabled) return "disabled";
  return voucher.expiresOn !== null && farmToday(now) > voucher.expiresOn ? "expired" : "valid";
}

/**
 * Find a voucher by the code a customer typed and tell whether it works.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * typedCode (string): code typed by the customer.
 * holderToken (string | null): browser of the customer, whose own hold does not count as a use.
 * now (Date): current instant.
 *
 * Return :
 * The voucher, or the reason of the refusal (Promise<{ voucher: Voucher } | { refusal: VoucherRefusal }>)
 */
export async function findUsableVoucher(
  db: Queryable, typedCode: string, holderToken: string | null, now: Date = new Date(),
): Promise<{ voucher: Voucher } | { refusal: VoucherRefusal }> {
  const code: string | null = normaliseVoucherCode(typedCode);
  const voucher: Voucher | undefined = code ? (await selectVouchers(db, "v.code = ?", [code], now))[0] : undefined;
  if (!voucher) return { refusal: "unknown" };
  // A voucher bought with simulated money must not open a real booking
  if (voucher.isTest && !isTestMode()) return { refusal: "test" };
  // The customer may go back and choose another slot
  const isOwnHold: boolean =
    holderToken !== null && voucher.usedBy?.status === "hold" && voucher.usedBy.holderHash === hashToken(holderToken);
  const state: VoucherState = getVoucherState(isOwnHold ? { ...voucher, usedBy: null } : voucher, now);
  return state === "valid" ? { voucher } : { refusal: state };
}

/**
 * Lock a voucher until the end of the transaction, so two bookings cannot use it together.
 *
 * Args :
 * connection (PoolConnection): transaction connection.
 * code (string): code typed by the customer.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function lockVoucherCode(connection: PoolConnection, code: string): Promise<void> {
  await connection.query("SELECT id FROM vouchers WHERE code = ? FOR UPDATE", [normaliseVoucherCode(code)]);
}
