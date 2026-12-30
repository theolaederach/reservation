import { redirect } from "next/navigation";
import { isPublicId } from "@/lib/booking/reservations";
import type { Reservation } from "@/lib/booking/reservations";
import { getPool } from "@/lib/db/pool";
import { getOwnedReservation } from "@/lib/owned-reservation";
import { getCurrentCustomer } from "@/lib/session-cookie";
import { hasTicket } from "@/lib/tickets/code";
import { respondWithTicketPdf } from "@/lib/tickets/printable";

/**
 * Show the ticket of the signed-in customer as a PDF.
 *
 * Args :
 * request (Request): received request.
 * context (RouteContext): public identifier of the reservation.
 *
 * Return :
 * The PDF, or an error page (Promise<Response>)
 */
export async function GET(request: Request, { params }: RouteContext<"/reservation/[publicId]/billet">): Promise<Response> {
  const { publicId } = await params;
  if (!isPublicId(publicId)) return new Response(null, { status: 404 });
  if (!(await getCurrentCustomer())) redirect(`/mes-reservations?suite=${publicId}`);
  const reservation: Reservation | null = await getOwnedReservation(publicId);
  if (!reservation || !hasTicket(reservation)) return new Response("Billet introuvable.", { status: 404 });
  return respondWithTicketPdf(getPool(), reservation);
}
