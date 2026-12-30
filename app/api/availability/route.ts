import type { NextRequest } from "next/server";
import { getAvailability, getSettings } from "@/lib/booking/calendar";
import type { Settings } from "@/lib/booking/calendar";
import type { Reservation } from "@/lib/booking/reservations";
import { listSessions, toPublicSessions } from "@/lib/booking/sessions";
import type { PublicSession } from "@/lib/booking/sessions";
import { addMonths, datesOfMonth, farmToday } from "@/lib/booking/time";
import { getActivity } from "@/lib/content/activities";
import type { Activity } from "@/lib/content/activities";
import { getPool } from "@/lib/db/pool";
import { logger } from "@/lib/logger";
import { getOwnedReservation } from "@/lib/owned-reservation";

/**
 * List the shared sessions of a month, to explain why the mornings are closed.
 *
 * Args :
 * month (string): month as "YYYY-MM".
 * now (Date): current instant.
 *
 * Return :
 * The sessions, in date order (Promise<PublicSession[]>)
 */
async function getMonthSessions(month: string, now: Date): Promise<PublicSession[]> {
  const dates: string[] = datesOfMonth(month);
  const settings: Settings = await getSettings(getPool());
  return toPublicSessions(await listSessions(getPool(), [dates[0], dates[dates.length - 1]], now), settings.minNoticeHours, now);
}

/**
 * Give the free start times to move a reservation of the signed-in customer.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 * month (string): month as "YYYY-MM".
 * now (Date): current instant.
 *
 * Return :
 * The start times per date, as JSON (Promise<Response>)
 */
async function getMoveAvailability(publicId: string, month: string, now: Date): Promise<Response> {
  const reservation: Reservation | null = await getOwnedReservation(publicId);
  if (!reservation) return Response.json({ error: "not_found" }, { status: 404 });
  const { activityId, startMinute, endMinute, rescheduleUntil, status } = reservation;
  const dates: string[] = datesOfMonth(month).filter((date) => rescheduleUntil === null || date <= rescheduleUntil);
  const days: Record<string, number[]> = await getAvailability(
    getPool(), activityId, dates, endMinute - startMinute, now, reservation.id, 1, reservation.endsAtClosing,
  );
  if (status === "confirmed" && days[reservation.date]) {
    // The current slot is not a new date
    days[reservation.date] = days[reservation.date].filter((start) => start !== startMinute);
    if (days[reservation.date].length === 0) delete days[reservation.date];
  }
  return Response.json({ days, sessions: await getMonthSessions(month, now) }, { headers: { "Cache-Control": "no-store" } });
}

/**
 * Give the free start times of a month.
 *
 * Args :
 * request (NextRequest): query with month as "YYYY-MM", then slug, duration in minutes and closing=1 to finish as the farm closes, or the reservation to move.
 *
 * Return :
 * The start times per date and the shared sessions, as JSON (Promise<Response>)
 */
export async function GET(request: NextRequest): Promise<Response> {
  const query: URLSearchParams = request.nextUrl.searchParams;
  const month: string = query.get("month") ?? "";
  const duration: number = Number(query.get("duration"));
  try {
    const now = new Date();
    const thisMonth: string = farmToday(now).slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month < thisMonth || month > addMonths(thisMonth, 12)) {
      return Response.json({ error: "invalid_month" }, { status: 400 });
    }
    const movedId: string | null = query.get("reservation");
    if (movedId !== null) return await getMoveAvailability(movedId, month, now);
    const activity: Activity | null = await getActivity(getPool(), query.get("slug") ?? "");
    if (!activity?.rates.some((rate) => rate.durationMinutes === duration)) {
      return Response.json({ error: "invalid_activity" }, { status: 400 });
    }
    const days: Record<string, number[]> = await getAvailability(
      getPool(), activity.id, datesOfMonth(month), duration, now, 0, 1, query.get("closing") === "1",
    );
    return Response.json({ days, sessions: await getMonthSessions(month, now) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    logger.error("Availability request failed", { error, month, duration });
    return Response.json({ error: "server_error" }, { status: 500 });
  }
}
