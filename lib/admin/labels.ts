import type { ReservationStatus } from "../booking/reservations.ts";
import { formatPrice } from "../format.ts";
import type { Payment } from "./reservations.ts";

export const STATUS_LABELS: Record<ReservationStatus, string> = {
  hold: "Créneau bloqué", awaiting_payment: "Paiement en cours", confirmed: "Confirmée",
  to_reschedule: "À replacer", cancelled: "Annulée", released: "Abandonnée",
};

/**
 * Describe a payment in a few words.
 *
 * Args :
 * payment (Payment | null): payment to describe.
 *
 * Return :
 * The description (string)
 */
export function describePayment(payment: Payment | null): string {
  if (!payment) return "Aucun paiement";
  const place: string = payment.providerId ? "en ligne" : "sur place";
  let text: string = `Non abouti (${payment.status})`;
  if (payment.status === "paid") text = `Payé ${place}`;
  else if (["open", "pending"].includes(payment.status)) text = payment.providerId ? "Paiement en cours" : "À payer sur place";
  if (payment.refundedCents > 0) text += `, ${formatPrice(payment.refundedCents)} remboursés`;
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
