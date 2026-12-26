import { createHash, randomUUID } from "node:crypto";
import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { withTransaction } from "../db/pool.ts";
import { getAvailableStarts, getSettings, lockDate } from "./calendar.ts";
import type { Queryable, Settings } from "./calendar.ts";
import { BookingError } from "./errors.ts";
import { getQuotes } from "./pricing.ts";
import type { Party, Quote, Rate } from "./pricing.ts";
import { isValidDate, toInstant } from "./time.ts";

export type HoldRequest = {
  slug: string;
  date: string;
  startMinute: number;
  durationMinutes: number;
  party: Party;
  optionIds: number[];
  holderToken: string;
};

export type Hold = {
  publicId: string;
  priceCents: number;
  expiresAt: Date;
};

export type ActiveHold = Hold & {
  slug: string;
  title: string;
  date: string;
  startMinute: number;
  endMinute: number;
  party: Party;
  options: string[];
};

/**
 * Hash the browser token that owns a hold, so the database never stores it.
 *
 * Args :
 * token (string): secret token of the browser.
 *
 * Return :
 * The SHA-256 hash in hexadecimal (string)
 */
function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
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
    isDefault: Boolean(row.is_default),
    notice: row.notice,
  }));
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
      "SELECT id FROM activities WHERE slug = ? AND is_active",
      [request.slug],
    );
    if (!activities[0]) throw new BookingError("activity_not_found");
    const activityId: number = activities[0].id;

    // The price always comes from the database, never from the browser
    const quotes: Quote[] = getQuotes(await getRates(connection, activityId), request.party);
    const quote: Quote | undefined = quotes.find((item) => item.durationMinutes === request.durationMinutes);
    if (!quote) throw new BookingError("invalid_request");

    const [options] = await connection.query<RowDataPacket[]>(
      "SELECT id FROM activity_options WHERE activity_id = ? AND is_active",
      [activityId],
    );
    const offeredIds: number[] = options.map((option) => option.id);
    const optionIds: number[] = [...new Set(request.optionIds)];
    // An activity with programme choices needs at least one of them
    const hasProgramme: boolean = offeredIds.length === 0 || optionIds.length > 0;
    if (!hasProgramme || !optionIds.every((id) => offeredIds.includes(id))) throw new BookingError("invalid_request");

    await lockDate(connection, request.date);
    const holderHash: string = hashToken(request.holderToken);
    await connection.query("UPDATE reservations SET status = 'released' WHERE holder_hash = ? AND status = 'hold'", [
      holderHash,
    ]);
    const starts: number[] = await getAvailableStarts(
      connection,
      activityId,
      request.date,
      request.durationMinutes,
      now,
    );
    if (!starts.includes(request.startMinute)) throw new BookingError("slot_unavailable");

    const settings: Settings = await getSettings(connection);
    const publicId: string = randomUUID();
    const expiresAt: Date = new Date(now.getTime() + settings.holdMinutes * 60_000);
    const { babies, children, teens, adults, seniors } = request.party;
    const [inserted] = await connection.query<ResultSetHeader>(
      `INSERT INTO reservations
         (public_id, activity_id, status, date, start_minute, end_minute, holder_hash, hold_expires_at,
          babies, children, teens, adults, seniors, price_cents)
       VALUES (?, ?, 'hold', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        publicId, activityId, request.date, request.startMinute, request.startMinute + request.durationMinutes,
        holderHash, expiresAt, babies, children, teens, adults, seniors, quote.priceCents,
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
 * Read the slot currently held by a browser.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * holderToken (string): secret token of the browser.
 * now (Date): current instant.
 *
 * Return :
 * The hold, or null when there is none or it has expired (Promise<ActiveHold | null>)
 */
export async function getActiveHold(
  db: Queryable,
  holderToken: string,
  now: Date = new Date(),
): Promise<ActiveHold | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT r.*, a.slug, a.title FROM reservations r JOIN activities a ON a.id = r.activity_id
     WHERE r.holder_hash = ? AND r.status = 'hold' AND r.hold_expires_at > ?
     ORDER BY r.id DESC LIMIT 1`,
    [hashToken(holderToken), now],
  );
  const row: RowDataPacket | undefined = rows[0];
  if (!row) return null;
  const [options] = await db.query<RowDataPacket[]>(
    `SELECT o.label FROM reservation_options ro JOIN activity_options o ON o.id = ro.option_id
     WHERE ro.reservation_id = ? ORDER BY o.position, o.id`,
    [row.id],
  );
  return {
    publicId: row.public_id,
    priceCents: row.price_cents,
    // The driver returns UTC text because dateStrings is enabled
    expiresAt: new Date(`${row.hold_expires_at.replace(" ", "T")}Z`),
    slug: row.slug,
    title: row.title,
    date: row.date,
    startMinute: row.start_minute,
    endMinute: row.end_minute,
    party: {
      babies: row.babies, children: row.children, teens: row.teens, adults: row.adults, seniors: row.seniors,
    },
    options: options.map((option) => option.label),
  };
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
    `UPDATE reservations SET status = 'awaiting_payment', hold_expires_at = NULL
     WHERE public_id = ? AND holder_hash = ? AND status = 'hold' AND hold_expires_at > ?`,
    [publicId, hashToken(holderToken), now],
  );
  if (result.affectedRows === 0) throw new BookingError("hold_expired");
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
      "SELECT * FROM reservations WHERE public_id = ? AND user_id = ? FOR UPDATE",
      [publicId, userId],
    );
    const reservation: RowDataPacket | undefined = rows[0];
    if (!reservation) throw new BookingError("reservation_not_found");

    const settings: Settings = await getSettings(connection);
    const isFarmCancellation: boolean = reservation.status === "to_reschedule";
    if (isFarmCancellation) {
      if (reservation.reschedule_until !== null && date > reservation.reschedule_until) {
        throw new BookingError("move_not_allowed");
      }
    } else {
      const deadline: number =
        toInstant(reservation.date, reservation.start_minute).getTime() - settings.minNoticeHours * 3_600_000;
      const canMove: boolean =
        reservation.status === "confirmed" &&
        reservation.customer_moves < settings.maxCustomerMoves &&
        now.getTime() <= deadline;
      if (!canMove) throw new BookingError("move_not_allowed");
    }

    const duration: number = reservation.end_minute - reservation.start_minute;
    const starts: number[] = await getAvailableStarts(
      connection, reservation.activity_id, date, duration, now, reservation.id,
    );
    if (!starts.includes(startMinute)) throw new BookingError("slot_unavailable");

    // A move caused by the farm does not use the customer's own move
    await connection.query(
      `UPDATE reservations
       SET date = ?, start_minute = ?, end_minute = ?, status = 'confirmed',
           customer_moves = customer_moves + ?, reschedule_until = NULL, reminder_sent_at = NULL
       WHERE id = ?`,
      [date, startMinute, startMinute + duration, isFarmCancellation ? 0 : 1, reservation.id],
    );
  });
}
