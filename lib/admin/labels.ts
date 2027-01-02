import { isInvoiced } from "../booking/groups.ts";
import type { Audience } from "../booking/groups.ts";
import type { ReservationStatus } from "../booking/reservations.ts";
import { formatPrice } from "../format.ts";
import type { Tone } from "../tone.ts";
import type { Payment, ReservationLine } from "./reservations.ts";

export const STATUS_LABELS: Record<ReservationStatus, string> = {
  hold: "Créneau bloqué", awaiting_payment: "Paiement en cours", confirmed: "Confirmée",
  to_reschedule: "À replacer", cancelled: "Annulée", released: "Abandonnée",
};

/**
 * Choose the label and the colour of a reservation in a list.
 *
 * Args :
 * line (object): status, date and payment of the reservation, the last day to pay its invoice, and a support to decide.
 * today (string): local date as "YYYY-MM-DD".
 *
 * Return :
 * The label and the meaning of its colour ({ label: string; tone: Tone })
 */
export function describeState(
  { status, date, payment, invoiceDueOn = null, isSupportPending = false }:
    Pick<ReservationLine, "status" | "date" | "payment"> & Partial<Pick<ReservationLine, "invoiceDueOn" | "isSupportPending">>,
  today: string,
): { label: string; tone: Tone } {
  const isOverdue: boolean = payment?.status === "open" && invoiceDueOn !== null && invoiceDueOn < today;
  if (isOverdue && ["confirmed", "cancelled"].includes(status)) return { label: "Facture échue", tone: "action" };
  if (status === "cancelled") return { label: STATUS_LABELS.cancelled, tone: "bad" };
  if (status === "to_reschedule") return { label: STATUS_LABELS.to_reschedule, tone: "action" };
  if (status === "awaiting_payment") return { label: STATUS_LABELS.awaiting_payment, tone: "waiting" };
  // Only a payment received for a slot that was already freed brings such a line here
  if (status !== "confirmed") return { label: "Payée sans créneau", tone: "action" };
  if (isSupportPending) return { label: "Soutien à décider", tone: "action" };
  const isPast: boolean = date < today;
  // Money still expected at the farm matters more than the date
  if (payment?.status === "open") return { label: isPast ? "Passée, non payée" : "À venir, non payée", tone: "waiting" };
  return isPast ? { label: "Passée", tone: "muted" } : { label: "À venir", tone: "good" };
}

/**
 * Describe a payment in a few words.
 *
 * Args :
 * payment (Payment | null): payment to describe.
 * hasVoucher (boolean): true when a voucher pays a part or everything.
 * audience (Audience): schools and childcare groups pay with an invoice.
 *
 * Return :
 * The description (string)
 */
export function describePayment(payment: Payment | null, hasVoucher: boolean = false, audience: Audience = "public"): string {
  if (!payment) return hasVoucher ? "Payé par bon" : "Aucun paiement";
  const hasInvoice: boolean = isInvoiced(audience);
  let place: string = payment.providerId ? "en ligne" : "sur place";
  if (hasInvoice) place = "sur facture";
  let text: string = `Non abouti (${payment.status})`;
  if (payment.status === "paid") text = `Payé ${place}`;
  else if (["open", "pending"].includes(payment.status)) text = payment.providerId ? "Paiement en cours" : `À payer ${place}`;
  else if (hasInvoice && payment.status === "canceled") text = "Facture annulée";
  if (payment.refundedCents > 0) text += `, ${formatPrice(payment.refundedCents)} remboursés`;
  if (hasVoucher) text += ", avec un bon";
  return payment.isTest ? `${text} (test)` : text;
}

/**
 * Describe the state of a newsletter.
 *
 * Args :
 * newsletter (object): progress of the sending.
 *
 * Return :
 * The description, such as "En cours, 25 sur 80" (string)
 */
export function describeSending(
  { isDraft, total, sent, pending }: { isDraft: boolean; total: number; sent: number; pending: number },
): string {
  if (isDraft) return "Brouillon";
  if (pending > 0) return `En cours, ${sent} sur ${total}`;
  const missing: number = total - sent;
  return `Envoyée à ${sent}${missing > 0 ? `, non confirmée pour ${missing}` : ""}`;
}

/**
 * Choose the colour of a newsletter.
 *
 * Args :
 * newsletter (object): progress of the sending.
 *
 * Return :
 * The meaning of the colour (Tone)
 */
export function getSendingTone(
  { isDraft, total, sent, pending }: { isDraft: boolean; total: number; sent: number; pending: number },
): Tone {
  if (isDraft) return "muted";
  if (pending > 0) return "waiting";
  return sent < total ? "action" : "good";
}

/**
 * Choose the label and the colour of a Saturday morning.
 *
 * Args :
 * session (object): seats, and whether a closure or a block stops the bookings.
 *
 * Return :
 * The label and the meaning of its colour ({ label: string; tone: Tone })
 */
export function describeSession(
  { isSuspended, seatsLeft, capacity }: { isSuspended: boolean; seatsLeft: number; capacity: number },
): { label: string; tone: Tone } {
  if (isSuspended) return { label: "Suspendu", tone: "muted" };
  if (seatsLeft === 0) return { label: "Complet", tone: "bad" };
  // A quarter of the seats is about one more family
  return seatsLeft <= capacity / 4 ? { label: "Presque complet", tone: "waiting" } : { label: "Places libres", tone: "good" };
}
