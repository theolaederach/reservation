import type { Pool, RowDataPacket } from "mysql2/promise";
import { AdminError } from "../admin/forms.ts";
import type { Queryable } from "../booking/calendar.ts";
import { BookingError } from "../booking/errors.ts";
import { getReservation } from "../booking/reservations.ts";
import type { Reservation } from "../booking/reservations.ts";
import { withTransaction } from "../db/pool.ts";
import { getExtraLines, issueInvoice } from "../invoices/invoices.ts";
import type { InvoiceLine } from "../invoices/invoices.ts";
import type { ReservationSupport, SheetDefaults, SheetTexts, SupportRates } from "./rates.ts";

/** Texts printed on the preparation sheet of one visit. */
export type VisitTexts = SheetTexts & { programme: string };

export type Support = ReservationSupport & {
  id: number;
  texts: VisitTexts;
  // True once the sheet left, or was ready to print for a school without an email address
  isPreparationSent: boolean;
  isStatementSent: boolean;
};

/**
 * Read the support of a reservation, with the texts of its sheet.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * reservationId (number): reservation to read.
 *
 * Return :
 * The support, or null when the school asked for none (Promise<Support | null>)
 */
export async function getSupport(db: Queryable, reservationId: number): Promise<Support | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM school_supports WHERE reservation_id = ?", [reservationId]);
  const row: RowDataPacket | undefined = rows[0];
  if (!row) return null;
  return {
    id: row.id, status: row.status, classCents: row.class_cents, cantonCents: row.canton_cents, fullPriceCents: row.full_price_cents,
    texts: { theme: row.theme, goals: row.goals, programme: row.programme, badWeather: row.bad_weather, clothing: row.clothing },
    isPreparationSent: row.preparation_sent_at !== null, isStatementSent: row.statement_sent_at !== null,
  };
}

/**
 * Accept or refuse the support of a school, then issue the invoice that waited for this answer.
 *
 * The farm can change its mind until the invoice is paid: a new invoice then replaces the first one.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the reservation.
 * isAccepted (boolean): answer of the farm.
 * now (Date): current instant.
 *
 * Return :
 * Nothing, an AdminError explains a refusal (Promise<void>)
 */
export async function decideSupport(pool: Pool, publicId: string, isAccepted: boolean, now: Date = new Date()): Promise<void> {
  const status: "accepted" | "refused" = isAccepted ? "accepted" : "refused";
  await withTransaction(pool, async (connection) => {
    await connection.query("SELECT id FROM reservations WHERE public_id = ? FOR UPDATE", [publicId]);
    const reservation: Reservation | null = await getReservation(connection, publicId);
    if (!reservation?.support) throw new AdminError("Cette réservation n'a pas de demande de soutien.");
    if (reservation.status === "to_reschedule") throw new AdminError("Enregistrez d'abord la nouvelle date de la visite.");
    if (reservation.status !== "confirmed") throw new BookingError("move_not_allowed");
    if (reservation.support.status === status) throw new AdminError("Cette réponse est déjà enregistrée. Rechargez la page.");
    const [payments] = await connection.query<RowDataPacket[]>(
      "SELECT id FROM payments WHERE reservation_id = ? AND mollie_id IS NULL AND status = 'open' FOR UPDATE", [reservation.id],
    );
    if (!payments[0]) throw new AdminError("La facture est déjà payée, la réponse ne peut plus changer.");

    const { classCents, fullPriceCents }: ReservationSupport = reservation.support;
    const extras: InvoiceLine[] = await getExtraLines(connection, reservation.id);
    const priceCents: number = extras.reduce((total, line) => total + line.amountCents, isAccepted ? classCents : fullPriceCents);
    if (priceCents <= 0) throw new AdminError("Le total doit rester supérieur à 0. Corrigez d'abord les lignes de la facture.");
    await connection.query("UPDATE reservations SET price_cents = ? WHERE id = ?", [priceCents, reservation.id]);
    await connection.query("UPDATE payments SET amount_cents = ?, updated_at = ? WHERE id = ?", [priceCents, now, payments[0].id]);
    await connection.query(
      "UPDATE school_supports SET status = ?, preparation_sent_at = NULL, statement_sent_at = NULL WHERE reservation_id = ?",
      [status, reservation.id],
    );
    // Sheets sent before this answer are no longer right
    await connection.query(
      "UPDATE school_documents SET replaced_at = ? WHERE reservation_id = ? AND kind <> 'signed' AND replaced_at IS NULL", [now, reservation.id],
    );
    await issueInvoice(connection, publicId, now);
  });
}

/**
 * Change the texts of the preparation sheet of one visit. The sheet already sent stays as it is.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the reservation.
 * texts (VisitTexts): new texts, already checked.
 *
 * Return :
 * Nothing, a reservation without support throws an AdminError (Promise<void>)
 */
export async function saveVisitTexts(pool: Pool, publicId: string, texts: VisitTexts): Promise<void> {
  const reservation: Reservation | null = await getReservation(pool, publicId);
  if (!reservation?.support) throw new AdminError("Cette réservation n'a pas de demande de soutien.");
  await pool.query(
    "UPDATE school_supports SET theme = ?, goals = ?, programme = ?, bad_weather = ?, clothing = ? WHERE reservation_id = ?",
    [texts.theme, texts.goals, texts.programme, texts.badWeather, texts.clothing, reservation.id],
  );
}

/**
 * Change the amounts and the starting texts of the support. Reservations already made keep theirs.
 *
 * Args :
 * pool (Pool): database pool.
 * rates (SupportRates): amounts for a day and for half a day.
 * texts (SheetDefaults): starting texts.
 *
 * Return :
 * Nothing, an unusable amount throws an AdminError (Promise<void>)
 */
export async function saveSupportSettings(pool: Pool, { day, half }: SupportRates, texts: SheetDefaults): Promise<void> {
  const isAmount = (cents: number): boolean => Number.isInteger(cents) && cents > 0;
  for (const { pupilCents, cantonCents } of [day, half]) {
    if (!isAmount(pupilCents) || (cantonCents !== null && !isAmount(cantonCents))) {
      throw new AdminError("Indiquez des montants supérieurs à 0, par exemple 10 ou 300.");
    }
  }
  await pool.query(
    `UPDATE settings SET support_day_pupil_cents = ?, support_day_canton_cents = ?, support_half_pupil_cents = ?, support_half_canton_cents = ?,
       sheet_theme = ?, sheet_goals = ?, sheet_welcome = ?, sheet_bad_weather = ?, sheet_clothing = ? WHERE id = 1`,
    [
      day.pupilCents, day.cantonCents, half.pupilCents, half.cantonCents,
      texts.theme, texts.goals, texts.welcome, texts.badWeather, texts.clothing,
    ],
  );
}
