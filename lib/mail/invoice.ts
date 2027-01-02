import { appUrl } from "../app-url.ts";
import type { Reservation } from "../booking/reservations.ts";
import { FARM } from "../farm.ts";
import { formatDate, formatPrice } from "../format.ts";
import type { Invoice } from "../invoices/invoices.ts";
import type { Mail } from "./mailer.ts";
import { calendarFile, composeMail, customerLink, listFacts } from "./reservation.ts";

const SIGNATURE: string[] = [`Pour toute question : ${FARM.phone} ou ${FARM.email}`, `${FARM.name}, ${FARM.owner}`];

/**
 * List the facts of an invoice.
 *
 * Args :
 * invoice (Invoice): invoice to describe.
 *
 * Return :
 * Pairs of label and value (string[][])
 */
function listInvoiceFacts(invoice: Invoice): string[][] {
  return [["Facture", invoice.number], ["Montant", formatPrice(invoice.amountCents)], ["Payable jusqu'au", formatDate(invoice.dueOn)]];
}

/**
 * Attach the PDF of an invoice to an email.
 *
 * Args :
 * mail (Mail): email to complete.
 * invoice (Invoice): invoice to attach.
 * pdf (Buffer): content of the PDF.
 *
 * Return :
 * The email with one more attachment (Mail)
 */
export function attachInvoice(mail: Mail, invoice: Invoice, pdf: Buffer): Mail {
  const file = { filename: `facture-${invoice.number}.pdf`, content: pdf, contentType: "application/pdf" };
  return { ...mail, attachments: [...(mail.attachments ?? []), file] };
}

/**
 * Write the confirmation sent to a school or a childcare group.
 *
 * Args :
 * reservation (Reservation): confirmed reservation.
 * invoice (Invoice | null): invoice to pay, null when it waits for an answer about the support or is already paid.
 *
 * Return :
 * The email, without the PDF of the invoice (Mail)
 */
export function buildGroupConfirmationMail(reservation: Reservation, invoice: Invoice | null): Mail {
  const facts: string[][] = listFacts(reservation);
  let state: string = "Votre réservation est confirmée et déjà payée.";
  if (invoice) state = "Votre réservation est confirmée. La facture est jointe à ce courriel.";
  else if (reservation.support?.status === "requested") {
    state = "Votre réservation est confirmée. La ferme examine votre demande de soutien de L'école à la ferme : vous recevrez ensuite la facture et, si le soutien est accordé, la feuille de préparation.";
  }
  const mail: Mail = composeMail(
    reservation.contact?.email ?? "",
    `Réservation confirmée - ${reservation.title}, ${formatDate(reservation.date)}`,
    [
      `Bonjour ${reservation.contact?.name ?? ""},`,
      state,
    ],
    invoice ? [...facts, ...listInvoiceFacts(invoice)] : facts,
    [
      `Adresse : ${FARM.street}, ${FARM.cityLabel}`,
      "Prévoyez des vêtements adaptés à la météo et des chaussures fermées.",
      ...(invoice ? ["Si le nombre d'enfants change, prévenez-nous : nous vous enverrons une facture corrigée. Attendez la visite pour payer si vous n'êtes pas sûr."] : []),
      "Pour déplacer ou annuler la visite, contactez la ferme. L'annulation est gratuite jusqu'à 7 jours avant.",
      ...SIGNATURE,
    ],
    customerLink(reservation, "Voir ma réservation"),
  );
  return { ...mail, attachments: [calendarFile(reservation)] };
}

/**
 * Send an invoice again, or remind a customer that it is overdue.
 *
 * Args :
 * reservation (Reservation): reservation of the invoice.
 * invoice (Invoice): invoice to pay.
 * isReminder (boolean): true when the invoice is overdue.
 *
 * Return :
 * The email, without the PDF of the invoice (Mail)
 */
export function buildInvoiceMail(reservation: Reservation, invoice: Invoice, isReminder: boolean): Mail {
  return composeMail(
    reservation.contact?.email ?? "",
    `${isReminder ? "Rappel - facture" : "Facture"} ${invoice.number} - ${reservation.title}`,
    [
      `Bonjour ${reservation.contact?.name ?? ""},`,
      isReminder
        ? "Sauf erreur de notre part, nous n'avons pas encore reçu le paiement de la facture jointe. Si vous l'avez déjà payée, ne tenez pas compte de ce message."
        : "Voici la facture de votre réservation.",
    ],
    [["Activité", reservation.title], ["Date", formatDate(reservation.date)], ...listInvoiceFacts(invoice)],
    SIGNATURE,
    customerLink(reservation, "Voir ma réservation"),
  );
}

/**
 * Ask the farm to look for the payment of an overdue invoice.
 *
 * Args :
 * reservation (Reservation): reservation of the invoice.
 * invoice (Invoice): overdue invoice.
 * to (string): address of the farm.
 * reminderDays (number): days before the customer gets a reminder.
 *
 * Return :
 * The email (Mail)
 */
export function buildOverdueMail(reservation: Reservation, invoice: Invoice, to: string, reminderDays: number): Mail {
  return composeMail(
    to,
    `À vérifier : facture ${invoice.number} échue`,
    [
      "Cette facture est échue. Vérifiez votre compte : si elle est payée, marquez-la comme payée dans le panel.",
      `Sinon, le client recevra un rappel dans ${reminderDays} jours.`,
    ],
    [
      ["Établissement", invoice.debtor.organisation], ["Contact", reservation.contact?.name ?? ""],
      ["Téléphone", reservation.contact?.phone ?? ""], ["Visite", formatDate(reservation.date)], ...listInvoiceFacts(invoice),
    ],
    [],
    { label: "Ouvrir dans le panel", url: appUrl(`/admin/reservations/${reservation.publicId}`) },
  );
}
