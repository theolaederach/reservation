import QRCode from "qrcode";
import type { Queryable } from "../booking/calendar.ts";
import type { Reservation } from "../booking/reservations.ts";
import { logger } from "../logger.ts";
import type { Mail } from "../mail/mailer.ts";
import { TICKET_SPOT } from "../mail/reservation.ts";
import { getTicketUrl, hasTicket } from "./code.ts";
import { createTicketPdf } from "./printable.ts";

const QR_CODE_CID = "billet@fermelesbiolles.ch";
const EXPLANATION = "Votre billet est joint à ce courriel. Présentez son QR code à votre arrivée, imprimé ou sur votre téléphone.";

/**
 * Add the ticket to an email: its QR code in the text, and the PDF as a file.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * mail (Mail): email about the reservation.
 * reservation (Reservation): reservation of the ticket.
 *
 * Return :
 * The email, unchanged when there is no ticket or when it could not be created (Promise<Mail>)
 */
export async function attachTicket(db: Queryable, mail: Mail, reservation: Reservation): Promise<Mail> {
  if (!mail.to || !hasTicket(reservation)) return mail;
  try {
    const pdf: Buffer = await createTicketPdf(db, reservation);
    // Many mail apps block images written in the HTML itself, so this one is an attached file
    const qrCode: Buffer = await QRCode.toBuffer(getTicketUrl(reservation.publicId), { margin: 2, width: 400 });
    const image: string =
      `<div style="text-align:center;margin:20px 0"><img src="cid:${QR_CODE_CID}" width="200" height="200" alt="QR code du billet">` +
      `<p>${EXPLANATION}</p></div>`;
    return {
      ...mail,
      text: `${mail.text}\n\n${EXPLANATION}`,
      html: mail.html.replace(TICKET_SPOT, image),
      attachments: [
        ...(mail.attachments ?? []),
        { filename: "billet-ferme-les-biolles.pdf", content: pdf, contentType: "application/pdf" },
        { filename: "billet-qr.png", content: qrCode, contentType: "image/png", cid: QR_CODE_CID },
      ],
    };
  } catch (error) {
    // The ticket also waits on the page of the reservation, so the email leaves without it
    logger.error("Ticket could not be attached", { error, publicId: reservation.publicId });
    return mail;
  }
}
