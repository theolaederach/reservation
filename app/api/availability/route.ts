import type { NextRequest } from "next/server";
import { getAvailability } from "@/lib/booking/calendar";
import { addMonths, datesOfMonth, farmToday } from "@/lib/booking/time";
import { getActivity } from "@/lib/content/activities";
import type { Activity } from "@/lib/content/activities";
import { getPool } from "@/lib/db/pool";
import { logger } from "@/lib/logger";

/**
 * Give the free start times of a month.
 *
 * Args :
 * request (NextRequest): query with slug, duration in minutes and month as "YYYY-MM".
 *
 * Return :
 * The start times per date, as JSON (Promise<Response>)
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
    const activity: Activity | null = await getActivity(getPool(), query.get("slug") ?? "");
    if (!activity?.rates.some((rate) => rate.durationMinutes === duration)) {
      return Response.json({ error: "invalid_activity" }, { status: 400 });
    }
    const days: Record<string, number[]> = await getAvailability(
      getPool(), activity.id, datesOfMonth(month), duration, now,
    );
    return Response.json({ days }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    logger.error("Availability request failed", { error, month, duration });
    return Response.json({ error: "server_error" }, { status: 500 });
  }
}
