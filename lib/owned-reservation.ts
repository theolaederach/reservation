import type { Customer } from "./auth/sessions";
import { getReservation } from "./booking/reservations";
import type { Reservation } from "./booking/reservations";
import { getPool } from "./db/pool";
import { getCurrentCustomer } from "./session-cookie";

/**
 * Read a reservation of the signed-in customer.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 *
 * Return :
 * The reservation, or null when it belongs to someone else (Promise<Reservation | null>)
 */
export async function getOwnedReservation(publicId: string): Promise<Reservation | null> {
  const customer: Customer | null = await getCurrentCustomer();
  if (!customer) return null;
  const reservation: Reservation | null = await getReservation(getPool(), publicId);
  return reservation?.userId === customer.id ? reservation : null;
}
