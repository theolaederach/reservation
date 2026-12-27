import { after } from "next/server";
import { getPool } from "../db/pool";
import { logger } from "../logger";
import { sendMail } from "../mail/mailer";
import { createCalendarClient } from "./caldav";
import type { CalendarClient } from "./caldav";
import { importBlocks } from "./import";
import type { ImportResult } from "./import";
import { syncCalendar } from "./sync";
import type { CalendarResult } from "./sync";

// Blocks are null when another run is in progress
export type FarmSync = { reservations: CalendarResult; blocks: ImportResult | null; failed: number };

/**
 * Read the events added by hand, then copy the reservations, when a calendar is configured.
 *
 * Return :
 * The result, or null without a calendar (Promise<FarmSync | null>)
 */
export async function syncFarmCalendar(): Promise<FarmSync | null> {
  const client: CalendarClient | null = createCalendarClient(process.env);
  if (!client) return null;
  let blocks: ImportResult | null;
  try {
    blocks = await importBlocks(getPool(), client, sendMail);
  } catch (error) {
    // The known blocks stay active and the reservations can still be copied
    logger.error("Calendar could not be read", { error });
    blocks = { added: 0, removed: 0, failed: 1 };
  }
  const reservations: CalendarResult = await syncCalendar(getPool(), client);
  return { reservations, blocks, failed: reservations.failed + (blocks?.failed ?? 0) };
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
