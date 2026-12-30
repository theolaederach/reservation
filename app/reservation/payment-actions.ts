"use server";

import { redirect } from "next/navigation";
import { BookingError } from "@/lib/booking/errors";
import { isInvoiced } from "@/lib/booking/groups";
import { getActiveHold, getDueCents } from "@/lib/booking/reservations";
import type { Reservation } from "@/lib/booking/reservations";
import { getPool } from "@/lib/db/pool";
import { FARM } from "@/lib/farm";
import { readHolderToken } from "@/lib/holder-cookie";
import { refreshCalendarLater } from "@/lib/farm-calendar/refresh";
import { logger } from "@/lib/logger";
import { sendMail } from "@/lib/mail/mailer";
import { mollie } from "@/lib/payments/mollie";
import { confirmGroup, confirmWithVoucher, startPayment } from "@/lib/payments/payments";
import { clearVoucherCode } from "@/lib/voucher-cookie";

/**
 * Lock the slot of this browser and open the payment page. A voucher that pays everything or an invoice confirms at once.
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
    if (token && hold) {
      if (isInvoiced(hold.audience)) {
        await confirmGroup(getPool(), hold.publicId, token, sendMail);
        refreshCalendarLater();
        destination = `/reservation/${hold.publicId}`;
      } else if (hold.voucher && getDueCents(hold) === 0) {
        await confirmWithVoucher(getPool(), hold.publicId, token, sendMail);
        refreshCalendarLater();
        await clearVoucherCode();
        destination = `/reservation/${hold.publicId}`;
      } else {
        destination = await startPayment(getPool(), mollie, hold.publicId, token);
      }
    }
  } catch (error) {
    if (error instanceof BookingError && error.code === "too_many_unpaid") {
      return `Vous avez déjà plusieurs réservations à venir. Pour en ajouter une, appelez la ferme au ${FARM.phone}.`;
    }
    if (error instanceof BookingError && error.code === "invoice_unavailable") {
      logger.error("An invoice could not be created, check the IBAN in the settings");
      return `La réservation en ligne est indisponible pour le moment. Appelez la ferme au ${FARM.phone}.`;
    }
    if (!(error instanceof BookingError)) {
      logger.error("Payment could not start", { error });
      return "La réservation n'a pas pu être terminée. Votre créneau reste bloqué, réessayez dans quelques instants.";
    }
  }
  redirect(destination);
}
