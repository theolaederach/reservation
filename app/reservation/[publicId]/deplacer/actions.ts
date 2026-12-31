"use server";

import { redirect } from "next/navigation";
import type { Customer } from "@/lib/auth/sessions";
import { BookingError } from "@/lib/booking/errors";
import { getReservation, moveByCustomer } from "@/lib/booking/reservations";
import type { Reservation } from "@/lib/booking/reservations";
import { getPool } from "@/lib/db/pool";
import { refreshCalendarLater } from "@/lib/farm-calendar/refresh";
import { attachInvitation } from "@/lib/invitations/mail";
import { logger } from "@/lib/logger";
import { sendMail } from "@/lib/mail/mailer";
import { buildChangeMail, buildFarmMoveMail } from "@/lib/mail/reservation";
import { getOwnedReservation } from "@/lib/owned-reservation";
import { getCurrentCustomer } from "@/lib/session-cookie";
import { attachTicket } from "@/lib/tickets/mail";

/**
 * Tell the customer and the farm about a move. A failure never undoes the move.
 *
 * Args :
 * before (Reservation): reservation before the move.
 *
 * Return :
 * Nothing (Promise<void>)
 */
async function sendMoveMails(before: Reservation): Promise<void> {
  try {
    const moved: Reservation | null = await getReservation(getPool(), before.publicId);
    if (!moved) return;
    const farmAddress: string | undefined = process.env.MAIL_FROM;
    if (!farmAddress) logger.warn("MAIL_FROM is not set, the farm is not notified");
    const results = await Promise.allSettled([
      attachTicket(getPool(), buildChangeMail(moved, { kind: "moved", isByCustomer: true }), moved)
        .then((mail) => attachInvitation(getPool(), mail, moved, true)).then(sendMail),
      farmAddress ? sendMail(buildFarmMoveMail(moved, farmAddress, before)) : undefined,
    ]);
    for (const result of results) {
      if (result.status === "rejected") logger.error("Move email failed", { error: result.reason, publicId: moved.publicId });
    }
  } catch (error) {
    logger.error("Move emails failed", { error, publicId: before.publicId });
  }
}

/**
 * Move a reservation of the signed-in customer.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 * date (string): new local date as "YYYY-MM-DD".
 * startMinute (number): new start in minutes since midnight.
 *
 * Return :
 * The reason of a refusal, a success opens the reservation (Promise<string>)
 */
export async function moveOwnReservation(publicId: string, date: string, startMinute: number): Promise<string> {
  if (typeof publicId !== "string" || typeof date !== "string" || !Number.isInteger(startMinute)) {
    return "Votre demande est incomplète. Rechargez la page et recommencez.";
  }
  try {
    const customer: Customer | null = await getCurrentCustomer();
    const before: Reservation | null = await getOwnedReservation(publicId);
    if (!customer || !before) return "Votre session est terminée. Rechargez la page pour vous reconnecter.";
    await moveByCustomer(getPool(), publicId, customer.id, date, startMinute);
    refreshCalendarLater();
    await sendMoveMails(before);
  } catch (error) {
    if (error instanceof BookingError) {
      if (error.code === "voucher_too_late") return "Cette date dépasse la validité de votre bon. Choisissez une date plus proche.";
      return error.code === "slot_unavailable"
        ? "Cette date n'est plus disponible. Choisissez-en une autre."
        : "Cette réservation ne peut plus être déplacée en ligne. Contactez la ferme.";
    }
    logger.error("Customer move failed", { error, publicId });
    return "La nouvelle date n'a pas pu être enregistrée. Réessayez dans quelques instants.";
  }
  redirect(`/reservation/${publicId}?deplacee=1`);
}
