import type { RowDataPacket } from "mysql2/promise";
import { loadPhoto } from "../activity-photo.ts";
import type { Queryable } from "../booking/calendar.ts";
import type { Reservation } from "../booking/reservations.ts";
import { logger } from "../logger.ts";
import { buildTicketPdf } from "./pdf.ts";
import type { TicketDetails } from "./pdf.ts";

/**
 * Read what a ticket shows besides the reservation.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * reservationId (number): reservation of the ticket.
 *
 * Return :
 * The photo and the state of the payment (Promise<TicketDetails>)
 */
async function getTicketDetails(db: Queryable, reservationId: number): Promise<TicketDetails> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT a.photo_url,
       EXISTS (SELECT 1 FROM payments p WHERE p.reservation_id = r.id AND p.mollie_id IS NULL AND p.status = 'open') AS is_due,
       EXISTS (SELECT 1 FROM payments p WHERE (p.reservation_id = r.id OR p.voucher_id = r.voucher_id) AND p.status = 'paid' AND p.is_test) AS is_test
     FROM reservations r JOIN activities a ON a.id = r.activity_id WHERE r.id = ?`,
    [reservationId],
  );
  return { photoUrl: rows[0].photo_url, isDue: Boolean(rows[0].is_due), isTest: Boolean(rows[0].is_test) };
}

/**
 * Create the PDF of a ticket with its photo. A photo problem gives a ticket without photo.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * reservation (Reservation): confirmed reservation.
 *
 * Return :
 * The PDF file (Promise<Buffer>)
 */
export async function createTicketPdf(db: Queryable, reservation: Reservation): Promise<Buffer> {
  const details: TicketDetails = await getTicketDetails(db, reservation.id);
  try {
    const photo: Buffer | null = await loadPhoto(db, details.photoUrl);
    if (photo) return await buildTicketPdf(reservation, details, photo);
  } catch (error) {
    logger.warn("Ticket photo could not be used", { error, publicId: reservation.publicId });
  }
  return buildTicketPdf(reservation, details, null);
}

/**
 * Send a ticket to the browser, which shows it instead of saving it.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * reservation (Reservation): confirmed reservation, already checked against the visitor's rights.
 *
 * Return :
 * The PDF, or an error page (Promise<Response>)
 */
export async function respondWithTicketPdf(db: Queryable, reservation: Reservation): Promise<Response> {
  try {
    return new Response(new Uint8Array(await createTicketPdf(db, reservation)), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="billet-ferme-les-biolles.pdf"',
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    logger.error("Ticket PDF could not be created", { error, publicId: reservation.publicId });
    return new Response("Le billet n'a pas pu être créé. Réessayez dans quelques instants.", { status: 500 });
  }
}
