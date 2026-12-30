import type { Queryable } from "../booking/calendar.ts";
import type { Reservation } from "../booking/reservations.ts";
import { logger } from "../logger.ts";
import { attachInvoice, buildGroupConfirmationMail, buildInvoiceMail } from "../mail/invoice.ts";
import type { Mail } from "../mail/mailer.ts";
import { getInvoice } from "./invoices.ts";
import type { Invoice } from "./invoices.ts";
import { buildInvoicePdf } from "./pdf.ts";

/**
 * Prepare the confirmation of a school or a childcare group, with its invoice.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * reservation (Reservation): confirmed reservation.
 *
 * Return :
 * The email (Promise<Mail>)
 */
export async function prepareGroupConfirmation(db: Queryable, reservation: Reservation): Promise<Mail> {
  const invoice: Invoice | null = await getInvoice(db, reservation.id);
  const mail: Mail = buildGroupConfirmationMail(reservation, invoice);
  return invoice ? attachInvoice(mail, invoice, await buildInvoicePdf(invoice)) : mail;
}

/**
 * Prepare the email that contains an invoice.
 *
 * Args :
 * reservation (Reservation): reservation of the invoice.
 * invoice (Invoice): invoice to pay.
 * isReminder (boolean): true when the invoice is overdue.
 *
 * Return :
 * The email (Promise<Mail>)
 */
export async function prepareInvoiceMail(reservation: Reservation, invoice: Invoice, isReminder: boolean): Promise<Mail> {
  return attachInvoice(buildInvoiceMail(reservation, invoice, isReminder), invoice, await buildInvoicePdf(invoice));
}

/**
 * Send an invoice to the browser, which shows it instead of saving it.
 *
 * Args :
 * invoice (Invoice): invoice, already checked against the visitor's rights.
 *
 * Return :
 * The PDF, or an error page (Promise<Response>)
 */
export async function respondWithInvoicePdf(invoice: Invoice): Promise<Response> {
  try {
    return new Response(new Uint8Array(await buildInvoicePdf(invoice)), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="facture-${invoice.number}.pdf"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    logger.error("Invoice PDF could not be created", { error, number: invoice.number });
    return new Response("La facture n'a pas pu être créée. Réessayez dans quelques instants.", { status: 500 });
  }
}
