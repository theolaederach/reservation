import { buildIcs } from "@/lib/booking/ics";
import type { Reservation } from "@/lib/booking/reservations";
import { getOwnedReservation } from "@/lib/owned-reservation";

/**
 * Send the calendar file of a confirmed reservation.
 *
 * Args :
 * _request (Request): unused.
 * context (RouteContext): public identifier of the reservation.
 *
 * Return :
 * The .ics file, or a 404 answer (Promise<Response>)
 */
export async function GET(
  _request: Request,
  context: RouteContext<"/reservation/[publicId]/agenda.ics">,
): Promise<Response> {
  const reservation: Reservation | null = await getOwnedReservation((await context.params).publicId);
  if (reservation?.status !== "confirmed") return new Response("Not found", { status: 404 });
  return new Response(buildIcs(reservation), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      // "inline" lets phones open the calendar app instead of saving the file
      "Content-Disposition": 'inline; filename="reservation.ics"',
      "Cache-Control": "private, no-store",
    },
  });
}
