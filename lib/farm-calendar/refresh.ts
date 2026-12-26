import { after } from "next/server";
import { getPool } from "../db/pool";
import { logger } from "../logger";
import { createCalendarClient } from "./caldav";
import type { CalendarClient } from "./caldav";
import { syncCalendar } from "./sync";
import type { CalendarResult } from "./sync";

/**
 * Update the farm's calendar, when one is configured.
 *
 * Return :
 * The result, or null without a calendar (Promise<CalendarResult | null>)
 */
export async function syncFarmCalendar(): Promise<CalendarResult | null> {
  const client: CalendarClient | null = createCalendarClient(process.env);
  return client ? syncCalendar(getPool(), client) : null;
}

/**
 * Update the farm's calendar once the answer is sent, so nobody waits for it.
 *
 * Return :
 * Nothing (void)
 */
export function refreshCalendarLater(): void {
  after(async () => {
    try {
      await syncFarmCalendar();
    } catch (error) {
      // The recurring task will try again
      logger.error("Calendar could not be updated", { error });
    }
  });
}
