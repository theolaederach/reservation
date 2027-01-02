import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import type { Queryable } from "../booking/calendar.ts";
import { formatPrice } from "../format.ts";

/** Answer of the farm to a school that asks for the support of "L'école à la ferme". */
export type SupportStatus = "requested" | "accepted" | "refused";

/** What each side pays. */
export type SupportQuote = { classCents: number; cantonCents: number };

export type ReservationSupport = SupportQuote & {
  status: SupportStatus;
  // Price without the support
  fullPriceCents: number;
};

// The canton pays nothing known while its amount is null, so the support is not offered
export type SupportRate = { pupilCents: number; cantonCents: number | null };
export type SupportRates = { day: SupportRate; half: SupportRate };

export type SheetTexts = { theme: string; goals: string; badWeather: string; clothing: string };
export type SheetDefaults = SheetTexts & { welcome: string };

// Visits of 4 hours or more count as a day on the official sheet
const DAY_MINUTES = 240;
// A smaller class pays for this number of pupils
export const MIN_PAID_PUPILS = 20;

/**
 * Tell if a visit counts as a day or as half a day.
 *
 * Args :
 * durationMinutes (number): length of the visit.
 *
 * Return :
 * True for a day (boolean)
 */
export function isFullDay(durationMinutes: number): boolean {
  return durationMinutes >= DAY_MINUTES;
}

/**
 * Compute what the class and the canton pay for a supported visit.
 *
 * Args :
 * rates (SupportRates): amounts chosen by the farm.
 * pupils (number): pupils of the class.
 * durationMinutes (number): length of the visit.
 *
 * Return :
 * Both amounts, or null when the support is not offered for this length (SupportQuote | null)
 */
export function quoteSupport(rates: SupportRates, pupils: number, durationMinutes: number): SupportQuote | null {
  const { pupilCents, cantonCents }: SupportRate = isFullDay(durationMinutes) ? rates.day : rates.half;
  return cantonCents === null ? null : { classCents: Math.max(MIN_PAID_PUPILS, pupils) * pupilCents, cantonCents };
}

/**
 * Describe the support of a visit in one line.
 *
 * Args :
 * support (ReservationSupport | null): support of the reservation.
 *
 * Return :
 * A label and a value, or null when there is nothing to say ([string, string] | null)
 */
export function describeSupport(support: ReservationSupport | null): [string, string] | null {
  if (support?.status === "requested") return ["Soutien demandé", `${formatPrice(support.classCents)} pour la classe si la ferme l'accepte`];
  if (support?.status === "accepted") return ["Soutien", `L'école à la ferme : le canton verse ${formatPrice(support.cantonCents)} en plus`];
  return null;
}

/**
 * Read the amounts of the support.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 *
 * Return :
 * The amounts for a day and for half a day (Promise<SupportRates>)
 */
export async function getSupportRates(db: Queryable): Promise<SupportRates> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT support_day_pupil_cents, support_day_canton_cents, support_half_pupil_cents, support_half_canton_cents
     FROM settings WHERE id = 1`,
  );
  if (!rows[0]) throw new Error("The settings row is missing");
  return {
    day: { pupilCents: rows[0].support_day_pupil_cents, cantonCents: rows[0].support_day_canton_cents },
    half: { pupilCents: rows[0].support_half_pupil_cents, cantonCents: rows[0].support_half_canton_cents },
  };
}

/**
 * Read the starting texts of the preparation sheet.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 *
 * Return :
 * The texts (Promise<SheetDefaults>)
 */
export async function getSheetDefaults(db: Queryable): Promise<SheetDefaults> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT sheet_theme, sheet_goals, sheet_welcome, sheet_bad_weather, sheet_clothing FROM settings WHERE id = 1",
  );
  if (!rows[0]) throw new Error("The settings row is missing");
  return {
    theme: rows[0].sheet_theme, goals: rows[0].sheet_goals, welcome: rows[0].sheet_welcome,
    badWeather: rows[0].sheet_bad_weather, clothing: rows[0].sheet_clothing,
  };
}

/**
 * Write the starting programme of a visit: the welcome, then the choices of the teacher.
 *
 * Args :
 * welcome (string): first step of every visit.
 * options (string[]): labels of the programme choices.
 *
 * Return :
 * One step per line (string)
 */
export function buildProgramme(welcome: string, options: string[]): string {
  // The advised school year helps to choose, it means nothing on the sheet
  return [welcome, ...options.map((label) => label.replace(/\s*\(dès la \d+H\)$/, ""))].filter(Boolean).join("\n").slice(0, 1000);
}

/**
 * Save the support of a reservation with its starting texts. It replaces a previous request.
 *
 * Args :
 * connection (PoolConnection): transaction connection.
 * reservationId (number): reservation of the school.
 * support (ReservationSupport): amounts and status.
 * now (Date): current instant.
 * programme (string): steps of the visit, one per line. Empty for the welcome and the choices of the teacher.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveSupport(
  connection: PoolConnection, reservationId: number, support: ReservationSupport, now: Date, programme: string = "",
): Promise<void> {
  const texts: SheetDefaults = await getSheetDefaults(connection);
  const [options] = await connection.query<RowDataPacket[]>(
    `SELECT o.label FROM reservation_options ro JOIN activity_options o ON o.id = ro.option_id
     WHERE ro.reservation_id = ? ORDER BY o.position, o.id`,
    [reservationId],
  );
  await connection.query(
    `REPLACE INTO school_supports
       (reservation_id, status, class_cents, canton_cents, full_price_cents, theme, goals, programme, bad_weather, clothing, requested_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      reservationId, support.status, support.classCents, support.cantonCents, support.fullPriceCents, texts.theme, texts.goals,
      programme || buildProgramme(texts.welcome, options.map((option) => option.label)), texts.badWeather, texts.clothing, now,
    ],
  );
}
