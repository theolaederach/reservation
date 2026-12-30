import type { Pool, ResultSetHeader } from "mysql2/promise";
import { isInvoiced } from "../booking/groups.ts";
import { countPeople } from "../booking/pricing.ts";
import { getDueCents, getReservation } from "../booking/reservations.ts";
import type { Reservation, ReservationStatus } from "../booking/reservations.ts";
import { farmToday } from "../booking/time.ts";
import { formatDate, formatInstant, formatPrice, formatTime } from "../format.ts";
import { describeParty } from "../mail/reservation.ts";
import { readTicket } from "../tickets/code.ts";
import type { ScannedCode } from "../tickets/code.ts";
import { describePayment } from "./labels.ts";
import { getPayment } from "./reservations.ts";
import type { Payment } from "./reservations.ts";

export type TicketView = {
  publicId: string;
  name: string;
  people: number;
  // Pairs of label and text, ready to show
  facts: [string, string][];
  // Payment still expected at the farm, null when there is none
  unpaid: { paymentId: number; amount: string } | null;
};

export type ScanResult =
  | { status: "voucher" | "unknown" }
  | { status: "accepted" | "already_used" | "other_day" | "refused"; message: string; ticket: TicketView };

const REFUSALS: Record<Exclude<ReservationStatus, "confirmed">, string> = {
  hold: "Cette réservation n'est pas terminée.",
  awaiting_payment: "Le paiement en ligne n'est pas terminé.",
  to_reschedule: "Cette réservation attend une nouvelle date.",
  cancelled: "Cette réservation est annulée.",
  released: "Cette réservation a été abandonnée.",
};

/**
 * Prepare what the farm reads after a scan.
 *
 * Args :
 * reservation (Reservation): reservation of the ticket.
 * payment (Payment | null): its payment, null when a voucher covers everything.
 *
 * Return :
 * The ticket (TicketView)
 */
function toTicketView(reservation: Reservation, payment: Payment | null): TicketView {
  const { voucher, contact } = reservation;
  const facts: [string, string][] = [
    ["Activité", reservation.title],
    ["Date", `${formatDate(reservation.date)}, ${formatTime(reservation.startMinute)} à ${formatTime(reservation.endMinute)}`],
    ["Groupe", describeParty(reservation.party)],
    ["Prix", formatPrice(reservation.priceCents)],
  ];
  if (voucher) facts.push(["Bon", `- ${formatPrice(voucher.coveredCents)}`], ["En plus du bon", formatPrice(getDueCents(reservation))]);
  facts.push(["Paiement", describePayment(payment, voucher !== null, reservation.audience)]);
  if (contact?.comment) facts.push(["Message", contact.comment]);
  const isUnpaid: boolean = payment?.status === "open" && payment.providerId === null;
  return {
    publicId: reservation.publicId, name: contact?.name || "Sans nom", people: countPeople(reservation.party), facts,
    unpaid: payment && isUnpaid ? { paymentId: payment.id, amount: formatPrice(payment.amountCents) } : null,
  };
}

/**
 * Record an arrival, at most once even when two phones scan the same ticket together.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the reservation.
 * acceptsOtherDay (boolean): true to accept a ticket whose date is not today.
 * now (Date): current instant.
 *
 * Return :
 * What happened, with the ticket when it exists (Promise<ScanResult>)
 */
export async function recordArrival(
  pool: Pool, publicId: string, acceptsOtherDay: boolean, now: Date = new Date(),
): Promise<ScanResult> {
  const today: string = farmToday(now);
  // Every condition is in the update itself, so nothing can change between a check and the change
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE reservations SET arrived_at = ?
     WHERE public_id = ? AND status = 'confirmed' AND arrived_at IS NULL AND (? OR date = ?)
       AND activity_id IN (SELECT id FROM activities WHERE audience = 'public')`,
    [now, publicId, acceptsOtherDay, today],
  );
  const reservation: Reservation | null = await getReservation(pool, publicId);
  if (!reservation) return { status: "unknown" };
  const ticket: TicketView = toTicketView(reservation, await getPayment(pool, reservation.id));
  if (result.affectedRows > 0) return { status: "accepted", message: "L'arrivée est enregistrée.", ticket };
  if (isInvoiced(reservation.audience)) {
    return { status: "refused", message: "Les écoles et les garderies n'ont pas de billet.", ticket };
  }
  if (reservation.status !== "confirmed") return { status: "refused", message: REFUSALS[reservation.status], ticket };
  if (reservation.arrivedAt) {
    return { status: "already_used", message: `Arrivée enregistrée le ${formatInstant(reservation.arrivedAt)}.`, ticket };
  }
  return { status: "other_day", message: `Ce billet est valable le ${formatDate(reservation.date)}, pas aujourd'hui.`, ticket };
}

/**
 * Check the QR code scanned by the farm, and record the arrival when the ticket is valid today.
 *
 * Args :
 * pool (Pool): database pool.
 * text (string): text read in the QR code.
 * acceptsOtherDay (boolean): true to accept a ticket whose date is not today.
 * now (Date): current instant.
 *
 * Return :
 * What happened, with the ticket when it exists (Promise<ScanResult>)
 */
export async function scanTicket(
  pool: Pool, text: string, acceptsOtherDay: boolean, now: Date = new Date(),
): Promise<ScanResult> {
  const code: ScannedCode = readTicket(text);
  return code.kind === "reservation" ? recordArrival(pool, code.publicId, acceptsOtherDay, now) : { status: code.kind };
}

/**
 * Erase an arrival recorded by mistake, so the ticket works again.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the reservation.
 *
 * Return :
 * True when there was an arrival to erase (Promise<boolean>)
 */
export async function cancelArrival(pool: Pool, publicId: string): Promise<boolean> {
  const [result] = await pool.query<ResultSetHeader>(
    "UPDATE reservations SET arrived_at = NULL WHERE public_id = ? AND arrived_at IS NOT NULL",
    [publicId],
  );
  return result.affectedRows > 0;
}
