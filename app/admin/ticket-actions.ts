"use server";

import { refresh } from "next/cache";
import { AdminError } from "@/lib/admin/forms";
import type { ActionResult } from "@/lib/admin/forms";
import { runAction } from "@/lib/admin/run-action";
import { cancelArrival, recordArrival, scanTicket } from "@/lib/admin/tickets";
import type { ScanResult } from "@/lib/admin/tickets";
import { requireAdmin } from "@/lib/admin-session";
import { getPool } from "@/lib/db/pool";
import { logger } from "@/lib/logger";

// Far longer than the address of a ticket
const MAX_CODE_LENGTH = 500;

/**
 * Check a scanned QR code and record the arrival.
 *
 * Args :
 * text (string): text read in the QR code.
 * acceptsOtherDay (boolean): true to accept a ticket whose date is not today.
 *
 * Return :
 * What happened, or null after an unexpected error (Promise<ScanResult | null>)
 */
export async function checkTicket(text: string, acceptsOtherDay: boolean): Promise<ScanResult | null> {
  await requireAdmin();
  if (typeof text !== "string" || text.length > MAX_CODE_LENGTH) return { status: "unknown" };
  try {
    const result: ScanResult = await scanTicket(getPool(), text, acceptsOtherDay === true);
    if (result.status === "accepted") refresh();
    return result;
  } catch (error) {
    logger.error("Ticket could not be checked", { error });
    return null;
  }
}

/**
 * Record the arrival of a customer without a ticket, whatever the date.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function markArrived(publicId: string): Promise<ActionResult> {
  return runAction(async () => {
    const result: ScanResult = await recordArrival(getPool(), String(publicId), true);
    if (result.status === "accepted") return result.message;
    throw new AdminError("message" in result ? result.message : "Cette réservation n'existe pas.");
  });
}

/**
 * Erase an arrival recorded by mistake.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function undoArrival(publicId: string): Promise<ActionResult> {
  return runAction(async () => {
    if (!(await cancelArrival(getPool(), String(publicId)))) throw new AdminError("Cette arrivée est déjà annulée.");
    return "Arrivée annulée. Le billet est de nouveau valable.";
  });
}
