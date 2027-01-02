import { randomUUID } from "node:crypto";
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { hashToken } from "../auth/tokens.ts";
import { logger } from "../logger.ts";
import { withTransaction } from "../db/pool.ts";
import { findUsableVoucher, lockVoucherCode } from "../vouchers/lookup.ts";
import type { Voucher, VoucherKind } from "../vouchers/lookup.ts";
import { getCreditCents, splitPrice } from "../vouchers/pricing.ts";
import { getAvailableStarts, getSettings, lockDate } from "./calendar.ts";
import type { Queryable, Settings } from "./calendar.ts";
import type { ContactFields } from "./contact.ts";
import { hasEnoughAdults } from "./adults.ts";
import type { AdultRule } from "./adults.ts";
import { BookingError } from "./errors.ts";
import { getMaxOptions, isGroupPartyValid, isInvoiced } from "./groups.ts";
import { isProgrammeComplete } from "./programmes.ts";
import type { Formula, Gift } from "./programmes.ts";
import type { Audience, GroupDetails } from "./groups.ts";
import { getSupportRates, quoteSupport, saveSupport } from "../school/rates.ts";
import type { ReservationSupport, SupportQuote } from "../school/rates.ts";
import { countPeople, getQuotes, isPartyAllowed } from "./pricing.ts";
import type { AgeCode, Party, Quote, Rate } from "./pricing.ts";
import { farmToday, isValidDate, toInstant } from "./time.ts";

const MAX_ACTIVE_HOLDS_PER_VISITOR = 3;
const MAX_HOLDS_PER_VISITOR_HOUR = 10;

export type HoldRequest = {
  slug: string;
  date: string;
  startMinute: number;
  durationMinutes: number;
  party: Party;
  optionIds: number[];
  holderToken: string;
  // Null when the address of the visitor is unknown
  visitorHash: string | null;
  // Without a code, the customer pays the full price
  voucherCode?: string | null;
};

export type Hold = {
  publicId: string;
  priceCents: number;
  expiresAt: Date;
};

export type ReservationStatus =
  | "hold"
  | "awaiting_payment"
  | "confirmed"
  | "to_reschedule"
  | "cancelled"
  | "released";

export type ReservationVoucher = {
  publicId: string;
  code: string;
  kind: VoucherKind;
  // Part of the price paid by the voucher
  coveredCents: number;
  valueCents: number;
  isReturned: boolean;
};

export type Reservation = {
  id: number;
  activityId: number;
  publicId: string;
  status: ReservationStatus;
  userId: number | null;
  priceCents: number;
  expiresAt: Date | null;
  slug: string;
  title: string;
  // True when the activity is shared with other families
  isSession: boolean;
  audience: Audience;
  // True when the customer can print invitations
  offersInvitations: boolean;
  // School or childcare group, null for the other customers
  group: GroupDetails | null;
  // Support of "L'école à la ferme" asked by a school, null without a request
  support: ReservationSupport | null;
  date: string;
  startMinute: number;
  endMinute: number;
  party: Party;
  options: string[];
  // True when the programme only exists at the end of the day
  endsAtClosing: boolean;
  gift: Gift | null;
  contact: ContactFields | null;
  customerMoves: number;
  calendarSequence: number;
  rescheduleUntil: string | null;
  // Set once the ticket was used at the farm
  arrivedAt: Date | null;
  voucher: ReservationVoucher | null;
};

/**
 * Compute what the customer pays, after the voucher.
 *
 * Args :
 * reservation (object): price and voucher of the reservation.
 *
 * Return :
 * The amount in centimes (number)
 */
export function getDueCents({ priceCents, voucher }: Pick<Reservation, "priceCents" | "voucher">): number {
  return priceCents - (voucher?.coveredCents ?? 0);
}

/**
 * Read the rates of an activity.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * activityId (number): activity to read.
 *
 * Return :
 * The rates (Promise<Rate[]>)
 */
export async function getRates(db: Queryable, activityId: number): Promise<Rate[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM rates WHERE activity_id = ?", [activityId]);
  return rows.map((row) => ({
    durationMinutes: row.duration_minutes,
    minPeople: row.min_people,
    maxPeople: row.max_people,
    maxChildren: row.max_children,
    baseCents: row.base_cents,
    minimumCents: row.minimum_cents,
    includedChildren: row.included_children,
    includedAdults: row.included_adults,
    extraChildCents: row.extra_child_cents,
    extraAdultCents: row.extra_adult_cents,
    ...(row.third_child_cents !== null && {
      family: { thirdChildCents: row.third_child_cents, nextChildCents: row.next_child_cents },
    }),
    isDefault: Boolean(row.is_default),
    ...(row.max_options !== null && { maxOptions: row.max_options }),
    notice: row.notice,
  }));
}

/**
 * Read what each duration of an activity offers. Hidden choices are left out.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * activityId (number): activity to read.
 *
 * Return :
 * The formulas, shortest first (Promise<Formula[]>)
 */
export async function getFormulas(db: Queryable, activityId: number): Promise<Formula[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT * FROM activity_formulas WHERE activity_id = ? ORDER BY duration_minutes", [activityId],
  );
  const [pairs] = await db.query<RowDataPacket[]>(
    `SELECT p.duration_minutes, p.first_option_id, p.second_option_id FROM option_pairs p
     JOIN activity_options x ON x.id = p.first_option_id AND x.is_active
     JOIN activity_options y ON y.id = p.second_option_id AND y.is_active
     WHERE p.activity_id = ? ORDER BY p.first_option_id, p.second_option_id`,
    [activityId],
  );
  const [doubles] = await db.query<RowDataPacket[]>(
    "SELECT id FROM activity_options WHERE activity_id = ? AND is_active AND counts_double ORDER BY id", [activityId],
  );
  return rows.map((row) => ({
    durationMinutes: row.duration_minutes,
    requiredOptions: row.required_options,
    info: row.info,
    offersGift: Boolean(row.offers_gift),
    pairs: pairs
      .filter((pair) => pair.duration_minutes === row.duration_minutes)
      .map((pair): [number, number] => [pair.first_option_id, pair.second_option_id]),
    doubleIds: doubles.map((option) => option.id),
  }));
}

/**
 * Read the age bands refused by an activity.
 *
 * Args :
 * row (RowDataPacket): row of the activities table.
 *
 * Return :
 * The refused age bands (AgeCode[])
 */
export function toExcludedAges(row: RowDataPacket): AgeCode[] {
  // The driver returns a SET column as text separated by commas
  return row.excluded_ages ? row.excluded_ages.split(",") : [];
}

/**
 * Read how many adults an activity requires.
 *
 * Args :
 * row (RowDataPacket): row of the activities table.
 *
 * Return :
 * The rule (AdultRule)
 */
export function toAdultRule(row: RowDataPacket): AdultRule {
  return { childrenPerAdult: row.children_per_adult, guidedChildren: row.guided_children };
}

/**
 * Refuse a hold when the visitor blocks too many slots, even with several browsers.
 *
 * Args :
 * connection (PoolConnection): transaction that locked the settings.
 * visitorHash (string): visitor to check.
 * now (Date): current instant.
 *
 * Return :
 * Nothing, an error explains a refusal (Promise<void>)
 */
async function checkVisitorHolds(connection: PoolConnection, visitorHash: string, now: Date): Promise<void> {
  const [rows] = await connection.query<RowDataPacket[]>(
    `SELECT COALESCE(SUM(created_at > ?), 0) AS recent,
       COALESCE(SUM(status = 'awaiting_payment' OR (status = 'hold' AND hold_expires_at > ?)), 0) AS active
     FROM reservations WHERE visitor_hash = ?`,
    [new Date(now.getTime() - 3_600_000), now, visitorHash],
  );
  if (Number(rows[0].recent) >= MAX_HOLDS_PER_VISITOR_HOUR || Number(rows[0].active) >= MAX_ACTIVE_HOLDS_PER_VISITOR) {
    logger.warn("Visitor limit reached", { action: "hold" });
    throw new BookingError("too_many_holds");
  }
}

/**
 * Check a voucher and compute the part of the price it covers. It stays locked until the end of the transaction.
 *
 * Args :
 * connection (PoolConnection): transaction connection.
 * code (string): code typed by the customer.
 * booking (object): activity, rates, date and full price of the booking.
 * now (Date): current instant.
 *
 * Return :
 * The voucher and the covered amount (Promise<{ voucherId: number; coveredCents: number }>)
 */
async function applyVoucher(
  connection: PoolConnection, code: string,
  booking: { activityId: number; rates: Rate[]; date: string; priceCents: number }, now: Date,
): Promise<{ voucherId: number; coveredCents: number }> {
  await lockVoucherCode(connection, code);
  const found = await findUsableVoucher(connection, code, null, now);
  if ("refusal" in found) throw new BookingError("voucher_unusable");
  const voucher: Voucher = found.voucher;
  if (voucher.activity && voucher.activity.id !== booking.activityId) throw new BookingError("voucher_unusable");
  if (voucher.expiresOn !== null && booking.date > voucher.expiresOn) throw new BookingError("voucher_too_late");
  return {
    voucherId: voucher.id,
    coveredCents: splitPrice(booking.priceCents, getCreditCents(voucher, booking.rates)).coveredCents,
  };
}

/**
 * Hold a slot while the customer verifies their email and starts the payment.
 *
 * A browser owns one hold at most: a new one replaces the previous one.
 *
 * Args :
 * pool (Pool): database pool.
 * request (HoldRequest): chosen activity, slot and group.
 * now (Date): current instant.
 *
 * Return :
 * The hold with its price and expiry (Promise<Hold>)
 */
export async function createHold(pool: Pool, request: HoldRequest, now: Date = new Date()): Promise<Hold> {
  if (!isValidDate(request.date) || request.holderToken.length < 32) throw new BookingError("invalid_request");

  return withTransaction(pool, async (connection) => {
    const [activities] = await connection.query<RowDataPacket[]>(
      "SELECT id, excluded_ages, session_capacity, audience, children_per_adult, guided_children FROM activities WHERE slug = ? AND is_active",
      [request.slug],
    );
    if (!activities[0]) throw new BookingError("activity_not_found");
    const activityId: number = activities[0].id;
    if (!isPartyAllowed(request.party, toExcludedAges(activities[0]))) throw new BookingError("invalid_request");
    if (isInvoiced(activities[0].audience)) {
      if (!isGroupPartyValid(request.party, activities[0].children_per_adult)) throw new BookingError("invalid_request");
      if (request.voucherCode) throw new BookingError("voucher_unusable");
    } else if (!hasEnoughAdults(request.party, toAdultRule(activities[0]))) {
      throw new BookingError("adults_missing");
    }

    // The price always comes from the database, never from the browser
    const rates: Rate[] = await getRates(connection, activityId);
    const quotes: Quote[] = getQuotes(rates, request.party);
    const quote: Quote | undefined = quotes.find((item) => item.durationMinutes === request.durationMinutes);
    if (!quote) throw new BookingError("invalid_request");

    const [options] = await connection.query<RowDataPacket[]>(
      "SELECT id, ends_at_closing FROM activity_options WHERE activity_id = ? AND is_active",
      [activityId],
    );
    const offeredIds: number[] = options.map((option) => option.id);
    const optionIds: number[] = [...new Set(request.optionIds)];
    // An activity with programme choices needs at least one of them
    const hasProgramme: boolean = offeredIds.length === 0 || optionIds.length > 0;
    if (!hasProgramme || !optionIds.every((id) => offeredIds.includes(id))) throw new BookingError("invalid_request");
    const maxOptions: number | null = getMaxOptions(rates, request.durationMinutes);
    if (maxOptions !== null && optionIds.length > maxOptions) throw new BookingError("invalid_request");
    const formula: Formula | undefined = (await getFormulas(connection, activityId))
      .find((item) => item.durationMinutes === request.durationMinutes);
    if (formula && formula.requiredOptions !== null && !isProgrammeComplete(formula, optionIds)) {
      throw new BookingError("invalid_request");
    }
    const gift: Gift | null = formula?.offersGift ? "honey" : null;
    const endsAtClosing: boolean = options.some((option) => option.ends_at_closing && optionIds.includes(option.id));

    // Holds are created one at a time, so parallel requests for several dates cannot bypass the limits
    if (request.visitorHash) await connection.query("SELECT id FROM settings WHERE id = 1 FOR UPDATE");
    await lockDate(connection, request.date);
    const holderHash: string = hashToken(request.holderToken);
    await connection.query("UPDATE reservations SET status = 'released' WHERE holder_hash = ? AND status = 'hold'", [
      holderHash,
    ]);
    if (request.visitorHash) await checkVisitorHolds(connection, request.visitorHash, now);
    const starts: number[] = await getAvailableStarts(
      connection,
      activityId,
      request.date,
      request.durationMinutes,
      now,
      0,
      countPeople(request.party),
      endsAtClosing,
    );
    if (!starts.includes(request.startMinute)) {
      throw new BookingError(activities[0].session_capacity === null ? "slot_unavailable" : "session_full");
    }

    const applied = request.voucherCode
      ? await applyVoucher(connection, request.voucherCode, { activityId, rates, date: request.date, priceCents: quote.priceCents }, now)
      : null;

    const settings: Settings = await getSettings(connection);
    const publicId: string = randomUUID();
    const expiresAt: Date = new Date(now.getTime() + settings.holdMinutes * 60_000);
    const { babies, children, juniors, teens, adults } = request.party;
    const [inserted] = await connection.query<ResultSetHeader>(
      `INSERT INTO reservations
         (public_id, activity_id, status, date, start_minute, end_minute, holder_hash, visitor_hash, hold_expires_at,
          babies, children, juniors, teens, adults, price_cents, voucher_id, voucher_cents, gift, created_at)
       VALUES (?, ?, 'hold', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        publicId, activityId, request.date, request.startMinute, request.startMinute + request.durationMinutes,
        holderHash, request.visitorHash, expiresAt, babies, children, juniors, teens, adults, quote.priceCents,
        applied?.voucherId ?? null, applied?.coveredCents ?? 0, gift, now,
      ],
    );
    if (optionIds.length > 0) {
      await connection.query("INSERT INTO reservation_options (reservation_id, option_id) VALUES ?", [
        optionIds.map((id) => [inserted.insertId, id]),
      ]);
    }
    return { publicId, priceCents: quote.priceCents, expiresAt };
  });
}

/**
 * Read one reservation with its activity and programme.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * condition (string): SQL condition written in this file, never by a visitor.
 * values (unknown[]): values of the condition.
 *
 * Return :
 * The latest matching reservation, or null (Promise<Reservation | null>)
 */
async function findReservation(db: Queryable, condition: string, values: unknown[]): Promise<Reservation | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT r.*, a.slug, a.title, a.session_capacity, a.audience, a.offers_invitations, g.organisation, g.street, g.postal_code, g.city, g.reference, g.grades,
       v.public_id AS voucher_public_id, v.code AS voucher_code, v.kind AS voucher_kind,
       v.value_cents AS voucher_value,
       s.status AS support_status, s.class_cents, s.canton_cents, s.full_price_cents
     FROM reservations r JOIN activities a ON a.id = r.activity_id LEFT JOIN vouchers v ON v.id = r.voucher_id
       LEFT JOIN reservation_groups g ON g.reservation_id = r.id LEFT JOIN school_supports s ON s.reservation_id = r.id
     WHERE ${condition} ORDER BY r.id DESC LIMIT 1`,
    values,
  );
  const row: RowDataPacket | undefined = rows[0];
  if (!row) return null;
  const [options] = await db.query<RowDataPacket[]>(
    `SELECT o.label, o.ends_at_closing FROM reservation_options ro JOIN activity_options o ON o.id = ro.option_id
     WHERE ro.reservation_id = ? ORDER BY o.position, o.id`,
    [row.id],
  );
  return {
    id: row.id,
    activityId: row.activity_id,
    publicId: row.public_id,
    status: row.status,
    userId: row.user_id,
    priceCents: row.price_cents,
    // The driver returns UTC text because dateStrings is enabled
    expiresAt: row.hold_expires_at === null ? null : new Date(`${row.hold_expires_at.replace(" ", "T")}Z`),
    slug: row.slug,
    title: row.title,
    isSession: row.session_capacity !== null,
    audience: row.audience,
    offersInvitations: Boolean(row.offers_invitations),
    group: row.organisation === null
      ? null
      : {
          organisation: row.organisation, street: row.street, postalCode: row.postal_code, city: row.city,
          reference: row.reference ?? "", grades: row.grades ?? "",
        },
    support: row.support_status === null
      ? null
      : {
          status: row.support_status, classCents: row.class_cents, cantonCents: row.canton_cents,
          fullPriceCents: row.full_price_cents,
        },
    date: row.date,
    startMinute: row.start_minute,
    endMinute: row.end_minute,
    party: {
      babies: row.babies, children: row.children, juniors: row.juniors, teens: row.teens, adults: row.adults,
    },
    options: options.map((option) => option.label),
    endsAtClosing: options.some((option) => Boolean(option.ends_at_closing)),
    gift: row.gift,
    contact:
      row.contact_name === null
        ? null
        : { name: row.contact_name, email: row.contact_email ?? "", phone: row.contact_phone, comment: row.comment ?? "" },
    customerMoves: row.customer_moves,
    calendarSequence: row.calendar_sequence,
    rescheduleUntil: row.reschedule_until,
    arrivedAt: row.arrived_at === null ? null : new Date(`${row.arrived_at.replace(" ", "T")}Z`),
    voucher: row.voucher_id === null
      ? null
      : {
          publicId: row.voucher_public_id, code: row.voucher_code, kind: row.voucher_kind,
          coveredCents: row.voucher_cents, valueCents: row.voucher_value, isReturned: Boolean(row.voucher_returned),
        },
  };
}

/**
 * Check the shape of a public identifier received in an address.
 *
 * Args :
 * text (string): text to check.
 *
 * Return :
 * True when it looks like an identifier (boolean)
 */
export function isPublicId(text: string): boolean {
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(text);
}

/**
 * Read a reservation by its public identifier.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * publicId (string): public identifier of the reservation.
 *
 * Return :
 * The reservation, or null when it does not exist (Promise<Reservation | null>)
 */
export async function getReservation(db: Queryable, publicId: string): Promise<Reservation | null> {
  return findReservation(db, "r.public_id = ?", [publicId]);
}

/**
 * Read the slot currently held by a browser.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * holderToken (string): secret token of the browser.
 * now (Date): current instant.
 *
 * Return :
 * The hold, or null when there is none or it has expired (Promise<Reservation | null>)
 */
export async function getActiveHold(
  db: Queryable,
  holderToken: string,
  now: Date = new Date(),
): Promise<Reservation | null> {
  return findReservation(db, "r.holder_hash = ? AND r.status = 'hold' AND r.hold_expires_at > ?", [
    hashToken(holderToken), now,
  ]);
}

/**
 * Find the reservation that this browser is paying.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * holderToken (string): secret token of the browser.
 *
 * Return :
 * The reservation, or null when no payment is in progress (Promise<Reservation | null>)
 */
export async function getReservationBeingPaid(db: Queryable, holderToken: string): Promise<Reservation | null> {
  return findReservation(db, "r.holder_hash = ? AND r.status = 'awaiting_payment'", [hashToken(holderToken)]);
}

/**
 * Save the details typed by the customer, who has just accepted the terms.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the reservation.
 * holderToken (string): browser token that created the hold.
 * contact (ContactFields): normalised and validated details.
 * wantsNewsletter (boolean): true when the optional box was ticked.
 * now (Date): current instant.
 * group (GroupDetails | null): validated organisation, required for a school or a childcare group.
 * wantsSupport (boolean): true when a school asks for the support of "L'école à la ferme".
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveContact(
  pool: Pool,
  publicId: string,
  holderToken: string,
  contact: ContactFields,
  wantsNewsletter: boolean,
  now: Date = new Date(),
  group: GroupDetails | null = null,
  wantsSupport: boolean = false,
): Promise<void> {
  await withTransaction(pool, async (connection) => {
    // Changing the details cancels a previous verification
    const [result] = await connection.query<ResultSetHeader>(
      `UPDATE reservations
       SET contact_name = ?, contact_email = ?, contact_phone = ?, comment = ?, wants_newsletter = ?,
           terms_accepted_at = ?, user_id = NULL
       WHERE public_id = ? AND holder_hash = ? AND status = 'hold' AND hold_expires_at > ?`,
      [
        contact.name, contact.email, contact.phone, contact.comment || null, wantsNewsletter, now,
        publicId, hashToken(holderToken), now,
      ],
    );
    if (result.affectedRows === 0) throw new BookingError("hold_expired");
    if (!group) return;
    const reservation: Reservation = (await getReservation(connection, publicId))!;
    await saveGroup(connection, reservation.id, group);
    const quote: SupportQuote | null = wantsSupport && reservation.audience === "school"
      ? quoteSupport(await getSupportRates(connection), reservation.party.children, reservation.endMinute - reservation.startMinute)
      : null;
    if (quote) {
      await saveSupport(connection, reservation.id, { ...quote, status: "requested", fullPriceCents: reservation.priceCents }, now);
    } else {
      await connection.query("DELETE FROM school_supports WHERE reservation_id = ?", [reservation.id]);
    }
  });
}

/**
 * Save the organisation behind a reservation.
 *
 * Args :
 * connection (PoolConnection): transaction connection.
 * reservationId (number): reservation to complete.
 * group (GroupDetails): validated details.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveGroup(connection: PoolConnection, reservationId: number, group: GroupDetails): Promise<void> {
  await connection.query(
    `REPLACE INTO reservation_groups (reservation_id, organisation, street, postal_code, city, reference, grades)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [reservationId, group.organisation, group.street, group.postalCode, group.city, group.reference || null, group.grades || null],
  );
}

/**
 * Create or update the account of a customer whose address was just verified.
 *
 * Args :
 * connection (PoolConnection): transaction connection.
 * row (RowDataPacket): reservation or voucher that contains the details.
 * now (Date): current instant.
 *
 * Return :
 * The customer's identifier (Promise<number>)
 */
export async function upsertCustomer(connection: PoolConnection, row: RowDataPacket, now: Date): Promise<number> {
  // LAST_INSERT_ID makes insertId return the existing customer as well.
  // An unticked box never cancels an earlier newsletter subscription.
  const [user] = await connection.query<ResultSetHeader>(
    `INSERT INTO users (email, name, phone, newsletter_opt_in_at, created_at) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id), name = VALUES(name), phone = VALUES(phone),
       newsletter_opt_in_at = COALESCE(newsletter_opt_in_at, VALUES(newsletter_opt_in_at))`,
    [row.contact_email, row.contact_name, row.contact_phone, row.wants_newsletter ? now : null, now],
  );
  return user.insertId;
}

/**
 * Link a held reservation to the customer who proved they own its email.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the reservation.
 * holderToken (string): browser token that created the hold.
 * verifiedEmail (string): address that was just verified.
 * now (Date): current instant.
 *
 * Return :
 * The customer's identifier (Promise<number>)
 */
export async function attachCustomer(
  pool: Pool,
  publicId: string,
  holderToken: string,
  verifiedEmail: string,
  now: Date = new Date(),
): Promise<number> {
  return withTransaction(pool, async (connection) => {
    // The address must still be the verified one, another tab may have changed it
    const [rows] = await connection.query<RowDataPacket[]>(
      `SELECT * FROM reservations
       WHERE public_id = ? AND holder_hash = ? AND contact_email = ? AND status = 'hold' AND hold_expires_at > ?
       FOR UPDATE`,
      [publicId, hashToken(holderToken), verifiedEmail, now],
    );
    const reservation: RowDataPacket | undefined = rows[0];
    if (!reservation) throw new BookingError("hold_expired");

    const userId: number = await upsertCustomer(connection, reservation, now);
    await connection.query("UPDATE reservations SET user_id = ? WHERE id = ?", [userId, reservation.id]);
    return userId;
  });
}

/**
 * Give up the slot held by a browser.
 *
 * Args :
 * pool (Pool): database pool.
 * holderToken (string): secret token of the browser.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function releaseHold(pool: Pool, holderToken: string): Promise<void> {
  await pool.query("UPDATE reservations SET status = 'released' WHERE holder_hash = ? AND status = 'hold'", [
    hashToken(holderToken),
  ]);
}

/**
 * Turn a valid hold into a lasting block, just before the payment is created.
 *
 * The customer must have verified their email first.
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
export async function lockForPayment(
  pool: Pool,
  publicId: string,
  holderToken: string,
  now: Date = new Date(),
): Promise<void> {
  // One atomic update: an expired hold can never be revived
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE reservations SET status = 'awaiting_payment'
     WHERE public_id = ? AND holder_hash = ? AND status = 'hold' AND hold_expires_at > ? AND user_id IS NOT NULL
       AND activity_id NOT IN (SELECT id FROM activities WHERE audience <> 'public')`,
    [publicId, hashToken(holderToken), now],
  );
  if (result.affectedRows === 0) throw new BookingError("hold_expired");
}

/**
 * Confirm a valid hold that a voucher pays completely.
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
export async function confirmWithoutPayment(
  pool: Pool, publicId: string, holderToken: string, now: Date = new Date(),
): Promise<void> {
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE reservations SET status = 'confirmed'
     WHERE public_id = ? AND holder_hash = ? AND status = 'hold' AND hold_expires_at > ? AND user_id IS NOT NULL
       AND voucher_id IS NOT NULL AND voucher_cents = price_cents`,
    [publicId, hashToken(holderToken), now],
  );
  if (result.affectedRows === 0) throw new BookingError("hold_expired");
}

/**
 * Turn a locked slot back into a hold when the payment could not be created.
 *
 * The hold keeps its first expiry, so this never gives extra time.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the reservation.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function unlockPayment(pool: Pool, publicId: string): Promise<void> {
  await pool.query("UPDATE reservations SET status = 'hold' WHERE public_id = ? AND status = 'awaiting_payment'", [
    publicId,
  ]);
}

/**
 * Apply the final payment result. Repeated calls have no further effect.
 *
 * The caller must first read the payment status from Mollie.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the reservation.
 * isPaid (boolean): true when paid, false when failed, cancelled or expired.
 *
 * Return :
 * True when the reservation changed (Promise<boolean>)
 */
export async function settlePayment(pool: Pool, publicId: string, isPaid: boolean): Promise<boolean> {
  const [result] = await pool.query<ResultSetHeader>(
    "UPDATE reservations SET status = ? WHERE public_id = ? AND status = 'awaiting_payment'",
    [isPaid ? "confirmed" : "released", publicId],
  );
  return result.affectedRows > 0;
}

export const REMINDER_HOURS = 48;

/**
 * Choose the reminder date to store when a reservation moves.
 *
 * Args :
 * date (string): new local date as "YYYY-MM-DD".
 * startMinute (number): new start in minutes since midnight.
 * now (Date): current instant.
 *
 * Return :
 * Null to send a reminder later, or now when the email about the move is enough (Date | null)
 */
export function getReminderAfterMove(date: string, startMinute: number, now: Date): Date | null {
  return toInstant(date, startMinute).getTime() - now.getTime() > REMINDER_HOURS * 3_600_000 ? null : now;
}

export type MovableReservation = Pick<
  Reservation,
  "status" | "date" | "startMinute" | "customerMoves" | "rescheduleUntil" | "audience" | "arrivedAt"
>;

export type MoveRefusal = "by_farm" | "status" | "arrived" | "already_moved" | "too_late";

/**
 * Tell why a customer cannot move a reservation.
 *
 * Args :
 * reservation (MovableReservation): reservation to check.
 * settings (Settings): booking settings.
 * now (Date): current instant.
 *
 * Return :
 * The reason, or null when the move is allowed (MoveRefusal | null)
 */
export function getMoveRefusal(reservation: MovableReservation, settings: Settings, now: Date): MoveRefusal | null {
  if (isInvoiced(reservation.audience)) return ["confirmed", "to_reschedule"].includes(reservation.status) ? "by_farm" : "status";
  if (reservation.status === "to_reschedule") {
    // The farm cancelled, so only the final date counts
    const isOver: boolean = reservation.rescheduleUntil !== null && farmToday(now) > reservation.rescheduleUntil;
    return isOver ? "too_late" : null;
  }
  if (reservation.status !== "confirmed") return "status";
  // Otherwise a ticket used before its date could be used again after a move
  if (reservation.arrivedAt !== null) return "arrived";
  const deadline: number =
    toInstant(reservation.date, reservation.startMinute).getTime() - settings.moveNoticeHours * 3_600_000;
  if (now.getTime() > deadline) return "too_late";
  return reservation.customerMoves < settings.maxCustomerMoves ? null : "already_moved";
}

export type CustomerReservation = Pick<
  Reservation,
  "publicId" | "status" | "title" | "date" | "startMinute" | "endMinute" | "priceCents"
>;

/**
 * List the reservations of a customer, latest date first.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * userId (number): signed-in customer.
 *
 * Return :
 * The reservations, without abandoned ones (Promise<CustomerReservation[]>)
 */
export async function listCustomerReservations(db: Queryable, userId: number): Promise<CustomerReservation[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT r.*, a.title FROM reservations r JOIN activities a ON a.id = r.activity_id
     WHERE r.user_id = ? AND r.status NOT IN ('hold', 'released') ORDER BY r.date DESC, r.start_minute DESC`,
    [userId],
  );
  return rows.map((row) => ({
    publicId: row.public_id, status: row.status, title: row.title, date: row.date, startMinute: row.start_minute,
    endMinute: row.end_minute, priceCents: row.price_cents,
  }));
}

/**
 * Move a customer's confirmed reservation. Activity, duration, group and price stay the same.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the reservation.
 * userId (number): signed-in customer.
 * date (string): new local date as "YYYY-MM-DD".
 * startMinute (number): new start in minutes since midnight.
 * now (Date): current instant.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function moveByCustomer(
  pool: Pool,
  publicId: string,
  userId: number,
  date: string,
  startMinute: number,
  now: Date = new Date(),
): Promise<void> {
  if (!isValidDate(date)) throw new BookingError("invalid_request");

  await withTransaction(pool, async (connection) => {
    await lockDate(connection, date);
    // Lock the reservation too, so two moves cannot both use the last allowed one
    const [rows] = await connection.query<RowDataPacket[]>(
      `SELECT r.*, (SELECT audience FROM activities WHERE id = r.activity_id) AS audience,
         EXISTS (SELECT 1 FROM reservation_options ro JOIN activity_options o ON o.id = ro.option_id
           WHERE ro.reservation_id = r.id AND o.ends_at_closing) AS ends_at_closing
       FROM reservations r
       WHERE public_id = ? AND user_id = ? FOR UPDATE`,
      [publicId, userId],
    );
    const reservation: RowDataPacket | undefined = rows[0];
    if (!reservation) throw new BookingError("reservation_not_found");

    const settings: Settings = await getSettings(connection);
    const isFarmCancellation: boolean = reservation.status === "to_reschedule";
    const current: MovableReservation = {
      status: reservation.status, date: reservation.date, startMinute: reservation.start_minute,
      customerMoves: reservation.customer_moves, rescheduleUntil: reservation.reschedule_until,
      audience: reservation.audience, arrivedAt: reservation.arrived_at,
    };
    const isTooLate: boolean = current.rescheduleUntil !== null && date > current.rescheduleUntil;
    // Choosing the current slot again would waste the customer's only move
    const isSameSlot: boolean = !isFarmCancellation && date === current.date && startMinute === current.startMinute;
    if (getMoveRefusal(current, settings, now) !== null || (isFarmCancellation && isTooLate)) {
      throw new BookingError("move_not_allowed");
    }
    if (isSameSlot) throw new BookingError("slot_unavailable");
    // The 12 months given after a cancellation by the farm replace the end date of the voucher
    if (reservation.voucher_id !== null && !isFarmCancellation) {
      const [vouchers] = await connection.query<RowDataPacket[]>("SELECT expires_on FROM vouchers WHERE id = ?", [reservation.voucher_id]);
      if (vouchers[0].expires_on !== null && date > vouchers[0].expires_on) throw new BookingError("voucher_too_late");
    }

    const duration: number = reservation.end_minute - reservation.start_minute;
    const people: number = reservation.children + reservation.juniors + reservation.teens + reservation.adults;
    const starts: number[] = await getAvailableStarts(
      connection, reservation.activity_id, date, duration, now, reservation.id, people, Boolean(reservation.ends_at_closing),
    );
    if (!starts.includes(startMinute)) throw new BookingError("slot_unavailable");

    // A move caused by the farm does not use the customer's own move
    await connection.query(
      `UPDATE reservations
       SET date = ?, start_minute = ?, end_minute = ?, status = 'confirmed',
           customer_moves = customer_moves + ?, calendar_sequence = calendar_sequence + 1,
           reschedule_until = NULL, reminder_sent_at = ?
       WHERE id = ?`,
      [
        date, startMinute, startMinute + duration, isFarmCancellation ? 0 : 1,
        getReminderAfterMove(date, startMinute, now), reservation.id,
      ],
    );
  });
}
