import type { Metadata } from "next";
import type { RowDataPacket } from "mysql2/promise";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AutoRefresh } from "@/components/auto-refresh";
import { ReservationSummary } from "@/components/reservation-summary";
import type { Reservation } from "@/lib/booking/reservations";
import { listAgeBands } from "@/lib/content/activities";
import { getPool } from "@/lib/db/pool";
import { FARM } from "@/lib/farm";
import { logger } from "@/lib/logger";
import { sendMail } from "@/lib/mail/mailer";
import { getOwnedReservation } from "@/lib/owned-reservation";
import { mollie } from "@/lib/payments/mollie";
import { syncPayment } from "@/lib/payments/payments";

export const instant = false;
export const metadata: Metadata = { title: "Votre réservation", robots: { index: false } };

/**
 * Result of the payment, where Mollie sends the customer back.
 *
 * Args :
 * params (Promise): public identifier of the reservation.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function PaymentResultPage({ params }: PageProps<"/reservation/[publicId]">) {
  // The payment status and the session must be read for each visit
  await connection();
  const { publicId } = await params;
  let reservation: Reservation | null = await getOwnedReservation(publicId);
  if (reservation?.status === "hold") redirect("/reservation");
  let checkoutUrl: string | null = null;

  if (reservation?.status === "awaiting_payment") {
    const [payments] = await getPool().query<RowDataPacket[]>(
      "SELECT mollie_id, checkout_url FROM payments WHERE reservation_id = ? ORDER BY id DESC LIMIT 1",
      [reservation.id],
    );
    checkoutUrl = payments[0]?.checkout_url ?? null;
    try {
      // The customer often comes back before the webhook arrives
      if (payments[0]) await syncPayment(getPool(), mollie, payments[0].mollie_id, sendMail);
    } catch (error) {
      logger.error("Payment status could not be read", { error, publicId });
    }
    reservation = await getOwnedReservation(publicId);
  }

  if (!reservation) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-24 text-center">
        <h1 className="text-4xl font-semibold text-bark-dark">Réservation introuvable</h1>
        <p className="mt-4">
          Ouvrez cette page avec le navigateur utilisé pour réserver. Si vous avez payé, les détails sont aussi dans votre
          courriel de confirmation.
        </p>
      </div>
    );
  }

  const isConfirmed: boolean = reservation.status === "confirmed";
  const isPending: boolean = reservation.status === "awaiting_payment";
  let title: string = "Paiement non abouti";
  if (isConfirmed) title = "Réservation confirmée";
  else if (isPending) title = "Paiement en cours";
  else if (reservation.status !== "released") title = "Votre réservation";

  return (
    <div className="mx-auto max-w-2xl px-4 pt-10">
      <h1 className="text-4xl font-semibold text-bark-dark">{title}</h1>
      <section className="mt-6 space-y-6 rounded-lg bg-white p-6 shadow-xl sm:p-8">
        {isConfirmed && (
          <p className="rounded-md bg-meadow-light p-4">
            Merci ! Une confirmation est envoyée à <strong className="break-all">{reservation.contact?.email}</strong>.
          </p>
        )}
        {isPending && (
          <div className="rounded-md bg-meadow-light p-4">
            <AutoRefresh />
            <p>
              Nous attendons la réponse de Mollie. Cette page se met à jour toute seule. Votre créneau reste bloqué tant que
              le paiement est ouvert.
            </p>
            {checkoutUrl && <a href={checkoutUrl} className="mt-3 inline-block font-bold underline">Reprendre le paiement</a>}
          </div>
        )}
        {reservation.status === "released" && (
          <p role="alert" className="rounded-md border border-red-800 bg-red-50 p-4 text-red-900">
            Le paiement a été annulé, refusé ou a expiré. Le créneau est de nouveau libre et aucune réservation n&apos;est
            enregistrée.
          </p>
        )}
        {["to_reschedule", "cancelled"].includes(reservation.status) && (
          <p className="rounded-md bg-meadow-light p-4">Cette réservation a été annulée. Contactez-nous au {FARM.phone}.</p>
        )}
        <ReservationSummary reservation={reservation} ageBands={await listAgeBands(getPool())} />
        {isConfirmed && (
          <a href={`/reservation/${publicId}/agenda.ics`} className="inline-block rounded-md bg-bark px-6 py-3 text-white hover:bg-bark-dark">
            Ajouter à mon agenda
          </a>
        )}
        {reservation.status === "released" && (
          <Link href={`/${reservation.slug}`} className="inline-block rounded-md bg-bark px-6 py-3 text-white hover:bg-bark-dark">
            Choisir un créneau
          </Link>
        )}
      </section>
    </div>
  );
}
