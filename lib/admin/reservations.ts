import { randomUUID } from "node:crypto";
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getBusyPeriods, getSettings, lockDate } from "../booking/calendar.ts";
import type { Queryable, Settings } from "../booking/calendar.ts";
import type { ContactFields } from "../booking/contact.ts";
import { BookingError } from "../booking/errors.ts";
import { isInvoiced } from "../booking/groups.ts";
import type { Audience, GroupDetails } from "../booking/groups.ts";
import { countPeople, getQuotes, isValidParty } from "../booking/pricing.ts";
import type { Party } from "../booking/pricing.ts";
import { getReminderAfterMove, getRates, getReservation, saveGroup } from "../booking/reservations.ts";
import type { Reservation, ReservationStatus } from "../booking/reservations.ts";
import { isSessionActivity, listSessions, SESSION_END, SESSION_MORNING_END, SESSION_START } from "../booking/sessions.ts";
import type { Session } from "../booking/sessions.ts";
import type { Interval } from "../booking/slots.ts";
import { farmToday, isValidDate } from "../booking/time.ts";
import { withTransaction } from "../db/pool.ts";
import { cancelInvoice, getExtraLines, issueInvoice, refreshInvoice } from "../invoices/invoices.ts";
import type { InvoiceLine } from "../invoices/invoices.ts";
import { getSupportRates, quoteSupport, saveSupport } from "../school/rates.ts";
import type { SupportQuote } from "../school/rates.ts";
import { logger } from "../logger.ts";
import { AdminError } from "./forms.ts";
import { locatePage, PAGE_SIZE } from "./pages.ts";
import type { ListPage } from "./pages.ts";
import { PaymentRefusedError } from "../payments/mollie.ts";
import type { PaymentProvider } from "../payments/mollie.ts";

export type ListView = "all" | "upcoming" | "todo" | "past" | "cancelled";

export type Payment = {
  id: number;
  providerId: string | null;
  status: string;
  amountCents: number;
  refundedCents: number;
  isTest: boolean;
};

export type ReservationLine = {
  publicId: string;
  status: ReservationStatus;
  title: string;
  date: string;
  startMinute: number;
  endMinute: number;
  name: string;
  phone: string;
  people: number;
  priceCents: number;
  payment: Payment | null;
  hasVoucher: boolean;
  audience: Audience;
  // Last day to pay the current invoice, null when there is none
  invoiceDueOn: string | null;
  // True when a school waits for the answer about its support
  isSupportPending: boolean;
  arrivedAt: Date | null;
};

export type EquivalentFormula = { activityId: number; title: string; durationMinutes: number };

export type ManualBooking = {
  activityId: number;
  date: string;
  startMinute: number;
  durationMinutes: number;
  party: Party;
  contact: ContactFields;
  // Required for a school or a childcare group
  group?: GroupDetails | null;
  // True when "L'école à la ferme" supports this visit of a school
  hasSupport?: boolean;
  // Steps printed on the sheet of a supported visit, one per line. Empty for the usual text
  programme?: string;
  priceCents: number | null;
  isPaid: boolean;
  allowClose: boolean;
  // True to exceed the seats of a session or the size of a family
  allowOverflow?: boolean;
};

type WantedPeriod = {
  activityId: number;
  date: string;
  startMinute: number;
  endMinute: number;
  people: number;
  allowClose: boolean;
  allowOverflow: boolean;
};

export const PAYMENT_COLUMNS = `p.id AS payment_id, p.mollie_id, p.status AS payment_status, p.amount_cents, p.refunded_cents, p.is_test`;
const PAYMENT_JOIN = "LEFT JOIN payments p ON p.id = (SELECT MAX(id) FROM payments WHERE reservation_id = r.id)";

/**
 * Convert the payment columns of a row.
 *
 * Args :
 * row (RowDataPacket): row that contains the payment columns.
 *
 * Return :
 * The payment, or null when there is none (Payment | null)
 */
export function toPayment(row: RowDataPacket): Payment | null {
  if (row.payment_id === null) return null;
  return {
    id: row.payment_id, providerId: row.mollie_id, status: row.payment_status, amountCents: row.amount_cents,
    refundedCents: row.refunded_cents, isTest: Boolean(row.is_test),
  };
}

/**
 * List reservations for the panel, latest visit first. The coming ones start with the next visit.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * view (ListView): group of reservations to show.
 * search (string): name, email or phone, which searches every group when set.
 * now (Date): current instant.
 * wantedPage (number): page to show, the first one is 1.
 *
 * Return :
 * One page of reservations (Promise<ListPage<ReservationLine>>)
 */
export async function listReservations(
  db: Queryable, view: ListView, search: string = "", now: Date = new Date(), wantedPage: number = 1,
): Promise<ListPage<ReservationLine>> {
  const today: string = farmToday(now);
  // Money received for a slot that is no longer reserved needs an answer
  const orphan: string = "(r.status = 'released' AND p.status = 'paid' AND p.refunded_cents < p.amount_cents)";
  // Abandoned bookings never show, unless they were paid
  const known: string = `(r.status NOT IN ('hold', 'released') OR ${orphan})`;
  const dueOn: string = "(SELECT MAX(i.due_on) FROM invoices i WHERE i.reservation_id = r.id AND i.status = 'issued')";
  const pending: string = "(r.status = 'confirmed' AND EXISTS (SELECT 1 FROM school_supports s WHERE s.reservation_id = r.id AND s.status = 'requested'))";
  const views: Record<ListView, [string, unknown[]]> = {
    all: [known, []],
    upcoming: ["r.status IN ('confirmed', 'awaiting_payment') AND r.date >= ?", [today]],
    todo: [`r.status = 'to_reschedule' OR ${orphan} OR ${pending} OR (p.status = 'open' AND ${dueOn} < ?)`, [today]],
    past: ["r.status = 'confirmed' AND r.date < ?", [today]],
    cancelled: ["r.status = 'cancelled'", []],
  };
  let [condition, values] = views[view];
  const order: string = view === "upcoming" && !search ? "ASC" : "DESC";
  if (search) {
    // Escape the wildcards, so they are searched as plain characters
    const pattern: string = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
    condition = `${known}
      AND (r.contact_name LIKE ? OR r.contact_email LIKE ? OR r.contact_phone LIKE ?)`;
    values = [pattern, pattern, pattern];
  }
  const [counts] = await db.query<RowDataPacket[]>(`SELECT COUNT(*) AS total FROM reservations r ${PAYMENT_JOIN} WHERE ${condition}`, values);
  const total: number = counts[0].total;
  const { page, pageCount, offset } = locatePage(total, wantedPage);
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT r.*, a.title, a.audience, g.organisation, ${dueOn} AS invoice_due_on, ${pending} AS is_support_pending, ${PAYMENT_COLUMNS} FROM reservations r
     LEFT JOIN reservation_groups g ON g.reservation_id = r.id
     JOIN activities a ON a.id = r.activity_id ${PAYMENT_JOIN}
     WHERE ${condition} ORDER BY r.date ${order}, r.start_minute ${order}, r.id ${order} LIMIT ? OFFSET ?`,
    [...values, PAGE_SIZE, offset],
  );
  const lines: ReservationLine[] = rows.map((row) => ({
    publicId: row.public_id, status: row.status, title: row.title, date: row.date, startMinute: row.start_minute,
    endMinute: row.end_minute, name: [row.organisation, row.contact_name].filter(Boolean).join(", "), phone: row.contact_phone ?? "",
    people: row.babies + row.children + row.juniors + row.teens + row.adults, priceCents: row.price_cents,
    payment: toPayment(row), hasVoucher: row.voucher_id !== null, audience: row.audience, invoiceDueOn: row.invoice_due_on,
    isSupportPending: Boolean(row.is_support_pending),
    arrivedAt: row.arrived_at === null ? null : new Date(`${row.arrived_at.replace(" ", "T")}Z`),
  }));
  return { lines, total, page, pageCount };
}

/**
 * Read the payment of a reservation.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * reservationId (number): reservation to read.
 *
 * Return :
 * The payment, or null when there is none (Promise<Payment | null>)
 */
export async function getPayment(db: Queryable, reservationId: number): Promise<Payment | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${PAYMENT_COLUMNS} FROM reservations r ${PAYMENT_JOIN} WHERE r.id = ?`,
    [reservationId],
  );
  return rows[0] ? toPayment(rows[0]) : null;
}

/**
 * Check that the admin can use a period. Opening hours and closures do not apply.
 *
 * Args :
 * connection (PoolConnection): connection that locked the date.
 * wanted (WantedPeriod): activity, date, times and seats. A shared session ignores the times.
 * now (Date): current instant.
 * ignoredReservationId (number): reservation being moved, 0 for none.
 *
 * Return :
 * The period to reserve, an error explains a refusal (Promise<Interval>)
 */
async function checkPeriod(
  connection: PoolConnection, wanted: WantedPeriod, now: Date, ignoredReservationId: number = 0,
): Promise<Interval> {
  const { activityId, date, people, allowClose, allowOverflow } = wanted;
  const isShared: boolean = await isSessionActivity(connection, activityId);
  const start: number = isShared ? SESSION_START : wanted.startMinute;
  const end: number = isShared ? SESSION_END : wanted.endMinute;
  // The comparison is false when a time is missing
  if (!(start < end && end <= 1440)) throw new BookingError("invalid_request");

  const [session]: Session[] = await listSessions(connection, [date, date], now, ignoredReservationId);
  if (isShared) {
    if (session?.activityId !== activityId) throw new BookingError("no_session");
    if (people > session.seatsLeft && !allowOverflow) throw new BookingError("session_full");
  } else if (session && start < SESSION_MORNING_END) {
    throw new BookingError("slot_unavailable");
  }

  const settings: Settings = await getSettings(connection);
  const busy = await getBusyPeriods(connection, [date, date], now, ignoredReservationId);
  const touches = (margin: number): boolean =>
    busy.some((period) => start < period.end + margin && end > period.start - margin);
  if (touches(0)) throw new BookingError("slot_unavailable");
  // The times of a session are fixed, so the margin is not a choice
  if (!isShared && !allowClose && touches(settings.bufferMinutes)) throw new BookingError("slot_too_close");
  return { start, end };
}

/**
 * Move a reservation from the panel. The customer keeps their own move.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the reservation.
 * date (string): new local date as "YYYY-MM-DD".
 * startMinute (number): new start in minutes since midnight, ignored for a shared session.
 * allowClose (boolean): true to accept less than the usual margin.
 * now (Date): current instant.
 * allowOverflow (boolean): true to exceed the seats of a session.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function moveByAdmin(
  pool: Pool, publicId: string, date: string, startMinute: number, allowClose: boolean, now: Date = new Date(),
  allowOverflow: boolean = false,
): Promise<void> {
  if (!isValidDate(date) || date < farmToday(now)) throw new BookingError("invalid_request");
  await withTransaction(pool, async (connection) => {
    await lockDate(connection, date);
    const [rows] = await connection.query<RowDataPacket[]>(
      "SELECT * FROM reservations WHERE public_id = ? AND status IN ('confirmed', 'to_reschedule') FOR UPDATE",
      [publicId],
    );
    const reservation: RowDataPacket | undefined = rows[0];
    if (!reservation) throw new BookingError("move_not_allowed");
    const { start, end } = await checkPeriod(connection, {
      activityId: reservation.activity_id, date, startMinute,
      endMinute: startMinute + reservation.end_minute - reservation.start_minute,
      people: reservation.children + reservation.juniors + reservation.teens + reservation.adults, allowClose, allowOverflow,
    }, now, reservation.id);
    // The ticket works again on another date. MariaDB assigns from left to right, so the date changes after the test
    await connection.query(
      `UPDATE reservations SET arrived_at = IF(date = ?, arrived_at, NULL), date = ?, start_minute = ?, end_minute = ?, status = 'confirmed',
         calendar_sequence = calendar_sequence + 1, reschedule_until = NULL, reminder_sent_at = ? WHERE id = ?`,
      [date, date, start, end, getReminderAfterMove(date, start, now), reservation.id],
    );
    // The visit will take place later, so its statement waits again
    await connection.query("UPDATE school_supports SET statement_sent_at = NULL WHERE reservation_id = ?", [reservation.id]);
    // The last day to pay follows the visit
    await refreshInvoice(connection, reservation.id, publicId, now);
  });
}

/**
 * Find the last date a customer can choose after a cancellation by the farm.
 *
 * Args :
 * now (Date): current instant.
 *
 * Return :
 * The date in 12 months as "YYYY-MM-DD" (string)
 */
export function getRescheduleLimit(now: Date): string {
  const limit = new Date(`${farmToday(now)}T00:00:00Z`);
  limit.setUTCFullYear(limit.getUTCFullYear() + 1);
  return limit.toISOString().slice(0, 10);
}

/**
 * Cancel for the farm: the customer has 12 months to agree on another date.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the reservation.
 * now (Date): current instant.
 *
 * Return :
 * The last possible date as "YYYY-MM-DD" (Promise<string>)
 */
export async function postponeByFarm(pool: Pool, publicId: string, now: Date = new Date()): Promise<string> {
  const until: string = getRescheduleLimit(now);
  const [result] = await pool.query<ResultSetHeader>(
    "UPDATE reservations SET status = 'to_reschedule', reschedule_until = ?, arrived_at = NULL WHERE public_id = ? AND status = 'confirmed'",
    [until, publicId],
  );
  if (result.affectedRows === 0) throw new BookingError("move_not_allowed");
  return until;
}

/**
 * Cancel for good and free the slot. Money is handled by a separate refund.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the reservation.
 * returnsVoucher (boolean): true to let the customer use their voucher again.
 * keepsInvoice (boolean): true when a school or a childcare group must still pay its invoice.
 *
 * Return :
 * True when the reservation changed (Promise<boolean>)
 */
export async function cancelReservation(
  pool: Pool, publicId: string, returnsVoucher: boolean = false, keepsInvoice: boolean = false,
): Promise<boolean> {
  return withTransaction(pool, async (connection) => {
    const [result] = await connection.query<ResultSetHeader>(
      `UPDATE reservations SET status = 'cancelled', voucher_returned = (? AND voucher_id IS NOT NULL)
       WHERE public_id = ? AND status IN ('confirmed', 'to_reschedule')`,
      [returnsVoucher, publicId],
    );
    if (result.affectedRows === 0) return false;
    const [rows] = await connection.query<RowDataPacket[]>("SELECT id FROM reservations WHERE public_id = ?", [publicId]);
    if (!keepsInvoice) await cancelInvoice(connection, rows[0].id);
    return true;
  });
}

export type GroupCorrection = {
  children: number;
  adults: number;
  // Price without the extra lines, null for the usual rate
  basePriceCents: number | null;
  // A discount is negative
  lines: InvoiceLine[];
};

/**
 * Correct the number of people and the extra lines of a school or a childcare group, then issue a new invoice.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the reservation.
 * correction (GroupCorrection): new group, price and lines.
 * now (Date): current instant.
 *
 * Return :
 * Nothing, an AdminError explains a refusal (Promise<void>)
 */
export async function correctGroup(
  pool: Pool, publicId: string, { children, adults, basePriceCents, lines }: GroupCorrection, now: Date = new Date(),
): Promise<void> {
  const party: Party = { babies: 0, children, juniors: 0, teens: 0, adults };
  if (!isValidParty(party) || children === 0) throw new AdminError("Indiquez au moins un enfant.");
  await withTransaction(pool, async (connection) => {
    await connection.query("SELECT id FROM reservations WHERE public_id = ? FOR UPDATE", [publicId]);
    const reservation: Reservation | null = await getReservation(connection, publicId);
    if (!reservation?.group || !["confirmed", "to_reschedule"].includes(reservation.status)) throw new BookingError("move_not_allowed");
    const { support } = reservation;
    if (support?.status === "requested") throw new AdminError("Acceptez ou refusez d'abord le soutien demandé : il change le prix.");

    const previousLines: InvoiceLine[] = await getExtraLines(connection, reservation.id);
    const previousBase: number = reservation.priceCents - previousLines.reduce((total, line) => total + line.amountCents, 0);
    const durationMinutes: number = reservation.endMinute - reservation.startMinute;
    const isSameCount: boolean = children === reservation.party.children;
    const fullCents: number | undefined = getQuotes(await getRates(connection, reservation.activityId), party)
      .find((quote) => quote.durationMinutes === durationMinutes)?.priceCents;
    const supported: SupportQuote | null = support && quoteSupport(await getSupportRates(connection), children, durationMinutes);
    const isSupported: boolean = support?.status === "accepted";
    const usualCents: number | undefined = isSupported ? supported?.classCents : fullCents;
    // The agreed price stays when only the lines or the adults change, even if the rates did
    const baseCents: number | undefined = basePriceCents ?? (isSameCount ? previousBase : usualCents);
    if (baseCents === undefined) throw new BookingError("no_rate");
    const totalCents: number = baseCents + lines.reduce((total, line) => total + line.amountCents, 0);
    if (totalCents <= 0) throw new AdminError("Le total doit rester supérieur à 0. Pour ne rien facturer, annulez la facture avec la réservation.");

    await connection.query("DELETE FROM reservation_lines WHERE reservation_id = ?", [reservation.id]);
    if (lines.length > 0) {
      await connection.query("INSERT INTO reservation_lines (reservation_id, label, amount_cents) VALUES ?", [
        lines.map((line) => [reservation.id, line.label, line.amountCents]),
      ]);
    }
    await connection.query("UPDATE reservations SET children = ?, adults = ?, price_cents = ? WHERE id = ?", [
      children, adults, totalCents, reservation.id,
    ]);
    if (support) {
      // Both prices follow the class, in case the farm changes its answer
      const classCents: number = isSupported ? baseCents : (!isSameCount && supported?.classCents) || support.classCents;
      const fullPriceCents: number = isSupported ? (!isSameCount && fullCents) || support.fullPriceCents : baseCents;
      await connection.query("UPDATE school_supports SET class_cents = ?, full_price_cents = ? WHERE reservation_id = ?", [
        classCents, fullPriceCents, reservation.id,
      ]);
    }
    if (!(await refreshInvoice(connection, reservation.id, publicId, now))) {
      throw new AdminError("Cette facture est déjà payée ou annulée, elle ne peut plus être corrigée.");
    }
    await connection.query(
      `UPDATE payments SET amount_cents = ?, updated_at = UTC_TIMESTAMP()
       WHERE reservation_id = ? AND mollie_id IS NULL AND status = 'open'`,
      [totalCents, reservation.id],
    );
  });
}

/**
 * Compute the value to keep when the activity of a voucher changes.
 *
 * Args :
 * priceCents (number): full price of the reservation.
 * voucherCents (number): value of the voucher.
 *
 * Return :
 * The highest of both, so extras already paid are never lost (number)
 */
const getTargetCents = (priceCents: number, voucherCents: number): number => Math.max(priceCents, voucherCents);

/**
 * List the activities that a customer can take instead, for the same value and group.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * reservation (Reservation): reservation made with an activity voucher.
 *
 * Return :
 * The other activities and durations, none without such a voucher (Promise<EquivalentFormula[]>)
 */
export async function listEquivalentFormulas(
  db: Queryable, { priceCents, voucher, party, activityId, startMinute, endMinute }:
  Pick<Reservation, "priceCents" | "voucher" | "party" | "activityId" | "startMinute" | "endMinute">,
): Promise<EquivalentFormula[]> {
  if (voucher?.kind !== "activity") return [];
  const targetCents: number = getTargetCents(priceCents, voucher.valueCents);
  const [activities] = await db.query<RowDataPacket[]>("SELECT id, title FROM activities WHERE is_active AND audience = 'public' ORDER BY position, id");
  const formulas: EquivalentFormula[] = [];
  for (const activity of activities) {
    for (const quote of getQuotes(await getRates(db, activity.id), party)) {
      const isCurrent: boolean = activity.id === activityId && quote.durationMinutes === endMinute - startMinute;
      if (quote.priceCents === targetCents && !isCurrent) {
        formulas.push({ activityId: activity.id, title: activity.title, durationMinutes: quote.durationMinutes });
      }
    }
  }
  return formulas;
}

/**
 * Change the activity of a reservation made with a voucher, for the same value.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the reservation.
 * choice (object): new activity, duration, date and start. allowClose accepts less than the usual margin, allowOverflow more people than the seats.
 * now (Date): current instant.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function changeActivity(
  pool: Pool, publicId: string,
  choice: { activityId: number; durationMinutes: number; date: string; startMinute: number; allowClose: boolean; allowOverflow?: boolean },
  now: Date = new Date(),
): Promise<void> {
  const { activityId, durationMinutes, date, startMinute } = choice;
  if (!isValidDate(date) || date < farmToday(now)) throw new BookingError("invalid_request");
  await withTransaction(pool, async (connection) => {
    await lockDate(connection, date);
    await connection.query("SELECT id FROM reservations WHERE public_id = ? FOR UPDATE", [publicId]);
    const reservation: Reservation | null = await getReservation(connection, publicId);
    if (!reservation?.voucher || !["confirmed", "to_reschedule"].includes(reservation.status)) {
      throw new BookingError("move_not_allowed");
    }
    const formulas: EquivalentFormula[] = await listEquivalentFormulas(connection, reservation);
    if (!formulas.some((formula) => formula.activityId === activityId && formula.durationMinutes === durationMinutes)) {
      throw new BookingError("no_rate");
    }
    const { start, end } = await checkPeriod(connection, {
      activityId, date, startMinute, endMinute: startMinute + durationMinutes, people: countPeople(reservation.party),
      allowClose: choice.allowClose, allowOverflow: choice.allowOverflow ?? false,
    }, now, reservation.id);
    // The customer pays nothing more: a value left by a smaller group is covered by the voucher
    const addedCents: number =
      getTargetCents(reservation.priceCents, reservation.voucher.valueCents) - reservation.priceCents;
    // The programme and the gift belong to the previous activity
    await connection.query("DELETE FROM reservation_options WHERE reservation_id = ?", [reservation.id]);
    // The ticket works again on another date, which is assigned after the test
    await connection.query(
      `UPDATE reservations SET arrived_at = IF(date = ?, arrived_at, NULL), gift = NULL, activity_id = ?, date = ?, start_minute = ?, end_minute = ?, status = 'confirmed',
         price_cents = price_cents + ?, voucher_cents = voucher_cents + ?, calendar_sequence = calendar_sequence + 1,
         reschedule_until = NULL, reminder_sent_at = ? WHERE id = ?`,
      [
        date, activityId, date, start, end, addedCents, addedCents, getReminderAfterMove(date, start, now),
        reservation.id,
      ],
    );
  });
}

/**
 * Record a booking taken by the farm, paid on site or with an invoice for a school or a childcare group.
 *
 * Args :
 * pool (Pool): database pool.
 * booking (ManualBooking): details typed by the admin.
 * now (Date): current instant.
 *
 * Return :
 * The public identifier of the reservation (Promise<string>)
 */
export async function createByAdmin(pool: Pool, booking: ManualBooking, now: Date = new Date()): Promise<string> {
  const { contact, date, startMinute } = booking;
  let { party } = booking;
  const people: number = countPeople(party);
  if (!isValidDate(date) || date < farmToday(now) || !isValidParty(party) || people === 0) {
    throw new BookingError("invalid_request");
  }
  return withTransaction(pool, async (connection) => {
    const [activities] = await connection.query<RowDataPacket[]>("SELECT audience FROM activities WHERE id = ?", [booking.activityId]);
    const isGroup: boolean = isInvoiced(activities[0]?.audience ?? "public");
    if (isGroup) {
      if (!booking.group) throw new AdminError("Remplissez les champs de l'établissement pour une école ou une garderie.");
      // These activities only count children and adults
      party = { babies: 0, children: party.children + party.juniors + party.teens, juniors: 0, teens: 0, adults: party.adults };
    }
    const isShared: boolean = await isSessionActivity(connection, booking.activityId);
    const durationMinutes: number = isShared ? SESSION_END - SESSION_START : booking.durationMinutes;
    const usualCents: number | undefined = getQuotes(await getRates(connection, booking.activityId), party)
      .find((quote) => quote.durationMinutes === durationMinutes)?.priceCents;
    // A family above the limit needs the agreement of the admin, then a price
    if (isShared && usualCents === undefined && !booking.allowOverflow) throw new BookingError("family_too_large");
    const supported: SupportQuote | null = booking.hasSupport && activities[0]?.audience === "school"
      ? quoteSupport(await getSupportRates(connection), party.children, durationMinutes)
      : null;
    if (booking.hasSupport && !supported) {
      throw new AdminError(activities[0]?.audience === "school"
        ? "Le soutien n'a pas de montant pour cette durée. Indiquez d'abord la part du canton dans les réglages."
        : "L'école à la ferme ne soutient que les excursions scolaires. Décochez la case pour cette activité.");
    }
    const priceCents: number | undefined = booking.priceCents ?? supported?.classCents ?? usualCents;
    if (priceCents === undefined) throw new BookingError("no_rate");
    await lockDate(connection, date);
    const { start, end } = await checkPeriod(connection, {
      activityId: booking.activityId, date, startMinute, endMinute: startMinute + durationMinutes, people,
      allowClose: booking.allowClose, allowOverflow: booking.allowOverflow ?? false,
    }, now);

    let userId: number | null = null;
    if (contact.email) {
      // Existing details stay: the customer typed them, and only a code gives access to the account
      const [user] = await connection.query<ResultSetHeader>(
        `INSERT INTO users (email, name, phone, created_at) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
        [contact.email, contact.name, contact.phone, now],
      );
      userId = user.insertId;
    }
    const publicId: string = randomUUID();
    const [inserted] = await connection.query<ResultSetHeader>(
      `INSERT INTO reservations
         (public_id, activity_id, user_id, status, date, start_minute, end_minute, babies, children, juniors, teens,
          adults, price_cents, contact_name, contact_email, contact_phone, comment, created_at)
       VALUES (?, ?, ?, 'confirmed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        publicId, booking.activityId, userId, date, start, end, party.babies, party.children, party.juniors,
        party.teens, party.adults, priceCents, contact.name, contact.email || null, contact.phone,
        contact.comment || null, now,
      ],
    );
    await connection.query(
      `INSERT INTO payments (reservation_id, mollie_id, status, amount_cents, is_test, created_at, updated_at)
       VALUES (?, NULL, ?, ?, FALSE, ?, ?)`,
      [inserted.insertId, booking.isPaid ? "paid" : "open", priceCents, now, now],
    );
    if (isGroup && booking.group) {
      await saveGroup(connection, inserted.insertId, booking.group);
      if (supported) {
        await saveSupport(connection, inserted.insertId, {
          status: "accepted", classCents: priceCents, cantonCents: supported.cantonCents, fullPriceCents: usualCents ?? priceCents,
        }, now, booking.programme);
      }
      if (!booking.isPaid) await issueInvoice(connection, publicId, now);
    }
    return publicId;
  });
}

/**
 * Record that a payment expected at the farm was received.
 *
 * Args :
 * pool (Pool): database pool.
 * paymentId (number): payment to update.
 *
 * Return :
 * True when the payment changed (Promise<boolean>)
 */
export async function markPaidOnSite(pool: Pool, paymentId: number): Promise<boolean> {
  // An online payment can only be confirmed by Mollie
  const [result] = await pool.query<ResultSetHeader>(
    "UPDATE payments SET status = 'paid', updated_at = UTC_TIMESTAMP() WHERE id = ? AND mollie_id IS NULL AND status = 'open'",
    [paymentId],
  );
  return result.affectedRows > 0;
}

/**
 * Refund all or part of a payment. A payment made on site is only recorded.
 *
 * Args :
 * pool (Pool): database pool.
 * provider (PaymentProvider): payment service.
 * payment (Payment): payment to refund.
 * amountCents (number): amount to give back.
 *
 * Return :
 * "done", or why nothing is certain (Promise<"done" | "invalid_amount" | "refused" | "unknown">)
 */
export async function refundPayment(
  pool: Pool, provider: PaymentProvider, payment: Payment, amountCents: number,
): Promise<"done" | "invalid_amount" | "refused" | "unknown"> {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) return "invalid_amount";
  // Reserve the amount first, so two clicks can never give back more than the payment
  const [reserved] = await pool.query<ResultSetHeader>(
    `UPDATE payments SET refunded_cents = refunded_cents + ?, updated_at = UTC_TIMESTAMP()
     WHERE id = ? AND status = 'paid' AND refunded_cents + ? <= amount_cents`,
    [amountCents, payment.id, amountCents],
  );
  if (reserved.affectedRows === 0) return "invalid_amount";
  if (payment.providerId === null) return "done";
  try {
    await provider.refund(payment.providerId, amountCents);
    return "done";
  } catch (error) {
    logger.error("Refund failed", { error, providerId: payment.providerId });
    // If Mollie did accept it, its webhook will write the right amount again
    await pool.query("UPDATE payments SET refunded_cents = GREATEST(refunded_cents, ?) - ? WHERE id = ?", [
      amountCents, amountCents, payment.id,
    ]);
    return error instanceof PaymentRefusedError ? "refused" : "unknown";
  }
}
