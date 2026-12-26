"use server";

import { redirect } from "next/navigation";
import { BookingError } from "@/lib/booking/errors";
import { getActiveHold } from "@/lib/booking/reservations";
import type { Reservation } from "@/lib/booking/reservations";
import { getPool } from "@/lib/db/pool";
import { readHolderToken } from "@/lib/holder-cookie";
import { logger } from "@/lib/logger";
import { mollie } from "@/lib/payments/mollie";
import { startPayment } from "@/lib/payments/payments";

/**
 * Lock the slot of this browser and open the payment page.
 *
 * Return :
 * A message when the payment could not start (Promise<string>)
 */
export async function payReservation(): Promise<string> {
  // The reservation page explains an expired hold or a payment already started
  let destination: string = "/reservation";
  try {
    const token: string | null = await readHolderToken();
    const hold: Reservation | null = token ? await getActiveHold(getPool(), token) : null;
    if (token && hold) destination = await startPayment(getPool(), mollie, hold.publicId, token);
  } catch (error) {
    if (!(error instanceof BookingError)) {
      logger.error("Payment could not start", { error });
      return "Le paiement n'a pas pu être ouvert. Votre créneau reste bloqué, réessayez dans quelques instants.";
    }
  }
  redirect(destination);
}
