import { requireAdmin } from "@/lib/admin-session";
import { getReservation, isPublicId } from "@/lib/booking/reservations";
import type { Reservation } from "@/lib/booking/reservations";
import { getPool } from "@/lib/db/pool";
import { hasTicket } from "@/lib/tickets/code";
import { respondWithTicketPdf } from "@/lib/tickets/printable";

/**
 * Show the ticket of any customer as a PDF, for example to print it for someone without email.
 *
 * Args :
 * request (Request): received request.
 * context (RouteContext): public identifier of the reservation.
 *
 * Return :
 * The PDF, or an error page (Promise<Response>)
 */
export async function GET(request: Request, { params }: RouteContext<"/admin/reservations/[publicId]/billet">): Promise<Response> {
  await requireAdmin();
  const { publicId } = await params;
  const reservation: Reservation | null = isPublicId(publicId) ? await getReservation(getPool(), publicId) : null;
  if (!reservation || !hasTicket(reservation)) return new Response("Billet introuvable.", { status: 404 });
  return respondWithTicketPdf(getPool(), reservation);
}
