import type { NextRequest } from "next/server";
import { getSettings } from "@/lib/booking/calendar";
import type { Settings } from "@/lib/booking/calendar";
import type { Reservation } from "@/lib/booking/reservations";
import { listSessions, toPublicSessions } from "@/lib/booking/sessions";
import type { PublicSession } from "@/lib/booking/sessions";
import { addMonths, datesOfMonth, farmToday } from "@/lib/booking/time";
import { getPool } from "@/lib/db/pool";
import { logger } from "@/lib/logger";
import { getOwnedReservation } from "@/lib/owned-reservation";

/**
 * Give the coming sessions shared by several families, with their free seats.
 *
 * Args :
 * request (NextRequest): query with the reservation to move, or nothing for a new booking.
 *
 * Return :
 * The sessions in date order, as JSON (Promise<Response>)
 */
export async function GET(request: NextRequest): Promise<Response> {
  try {
    const now = new Date();
    const today: string = farmToday(now);
    // Same limit as the calendar of the other activities
    const lastDate: string = datesOfMonth(addMonths(today.slice(0, 7), 12)).at(-1) ?? today;
    const movedId: string | null = request.nextUrl.searchParams.get("reservation");
    const moved: Reservation | null = movedId === null ? null : await getOwnedReservation(movedId);
    if (movedId !== null && !moved) return Response.json({ error: "not_found" }, { status: 404 });

    const settings: Settings = await getSettings(getPool());
    const sessions: PublicSession[] = toPublicSessions(
      await listSessions(getPool(), [today, lastDate], now, moved?.id ?? 0), settings.minNoticeHours, now,
    ).filter(({ date }) => {
      if (!moved) return true;
      // The current date is not a new one, unless the farm cancelled it
      if (moved.status === "confirmed" && date === moved.date) return false;
      return moved.rescheduleUntil === null || date <= moved.rescheduleUntil;
    });
    return Response.json({ sessions }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    logger.error("Sessions request failed", { error });
    return Response.json({ error: "server_error" }, { status: 500 });
  }
}
