import type { Metadata } from "next";
import type { RowDataPacket } from "mysql2/promise";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AutoRefresh } from "@/components/auto-refresh";
import { QrCode } from "@/components/qr-code";
import { ReservationSummary } from "@/components/reservation-summary";
import { getSettings } from "@/lib/booking/calendar";
import type { Settings } from "@/lib/booking/calendar";
import { buildGoogleCalendarUrl } from "@/lib/booking/ics";
import { getPayment } from "@/lib/admin/reservations";
import { getMoveRefusal } from "@/lib/booking/reservations";
import type { MoveRefusal, Reservation } from "@/lib/booking/reservations";
import { listAgeBands } from "@/lib/content/activities";
import { getPool } from "@/lib/db/pool";
import { FARM } from "@/lib/farm";
import { formatDate, formatInstant, formatPrice } from "@/lib/format";
import { refreshCalendarLater } from "@/lib/farm-calendar/refresh";
import { hasInvitations } from "@/lib/invitations/content";
import { getInvitationTexts } from "@/lib/invitations/gallery";
import type { InvitationTexts } from "@/lib/invitations/texts";
import { getInvoice } from "@/lib/invoices/invoices";
import type { Invoice } from "@/lib/invoices/invoices";
import { logger } from "@/lib/logger";
import { sendMail } from "@/lib/mail/mailer";
import { getOwnedReservation } from "@/lib/owned-reservation";
import { mollie } from "@/lib/payments/mollie";
import { syncPayment } from "@/lib/payments/payments";
import { getCurrentCustomer } from "@/lib/session-cookie";
import { getTicketUrl, hasTicket } from "@/lib/tickets/code";

export const instant = false;
export const metadata: Metadata = { title: "Votre réservation", robots: { index: false } };

const MOVE_REFUSALS: Record<MoveRefusal, string> = {
  by_farm: "Pour déplacer ou annuler cette réservation, contactez la ferme.",
  status: "",
  arrived: "Votre arrivée à la ferme est déjà enregistrée.",
  already_moved: "Vous avez déjà déplacé cette réservation.",
  too_late: "Le délai pour choisir une autre date en ligne est dépassé.",
};

/**
 * Reservation of a customer. Mollie also sends them back here after the payment.
 *
 * Args :
 * params (Promise): public identifier of the reservation.
 * searchParams (Promise): set after a successful move.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function ReservationDetailsPage({ params, searchParams }: PageProps<"/reservation/[publicId]">) {
  // The payment status and the session must be read for each visit
  await connection();
  const { publicId } = await params;
  // Links in emails also open on a device that is not signed in yet
  if (!(await getCurrentCustomer())) redirect(`/mes-reservations?suite=${encodeURIComponent(publicId)}`);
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
    if (reservation?.status === "confirmed") refreshCalendarLater();
  }

  if (!reservation) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-24 text-center">
        <h1 className="text-4xl font-semibold text-bark-dark">Réservation introuvable</h1>
        <p className="mt-4">
          Vous êtes peut-être connecté avec une autre adresse que celle de la réservation.
        </p>
        <Link href="/mes-reservations" className="mt-8 inline-block pressable rounded-md bg-bark px-6 py-3 text-white hover:bg-bark-dark">
          Mes réservations
        </Link>
      </div>
    );
  }

  const settings: Settings = await getSettings(getPool());
  const refusal: MoveRefusal | null = getMoveRefusal(reservation, settings, new Date());
  const invoice: Invoice | null = reservation.group ? await getInvoice(getPool(), reservation.id) : null;
  const isInvoicePaid: boolean = invoice !== null && (await getPayment(getPool(), reservation.id))?.status === "paid";
  const invitationTexts: InvitationTexts | null = hasInvitations(reservation, new Date()) ? await getInvitationTexts(getPool()) : null;
  const isMoved: boolean = (await searchParams).deplacee === "1";
  const isConfirmed: boolean = reservation.status === "confirmed";
  const isPending: boolean = reservation.status === "awaiting_payment";
  let title: string = "Paiement non abouti";
  if (isConfirmed) title = "Réservation confirmée";
  else if (isPending) title = "Paiement en cours";
  else if (reservation.status === "to_reschedule") title = reservation.group ? "Date à fixer avec la ferme" : "Choisissez une nouvelle date";
  else if (reservation.status === "cancelled") title = "Réservation annulée";

  return (
    <div className="mx-auto max-w-2xl px-4 pt-10">
      <h1 className="text-4xl font-semibold text-bark-dark">{title}</h1>
      <section className="mt-6 space-y-6 rounded-lg bg-white p-6 shadow-xl sm:p-8">
        {isConfirmed && (
          <p className="rounded-md bg-meadow-light p-4">
            {isMoved && "Votre nouvelle date est enregistrée. "}
            Une confirmation a été envoyée à <strong className="break-all">{reservation.contact?.email}</strong>.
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
        {reservation.status === "to_reschedule" && (
          <p className="rounded-md bg-meadow-light p-4">
            La ferme a dû annuler la date ci-dessous. Votre réservation reste valable
            {reservation.rescheduleUntil && ` jusqu'au ${formatDate(reservation.rescheduleUntil)}`}.
          </p>
        )}
        {reservation.status === "cancelled" && (
          <p className="rounded-md bg-meadow-light p-4">Cette réservation est annulée. Pour toute question : {FARM.phone}.</p>
        )}
        {hasTicket(reservation) && (
          <div className="rounded-md border border-bark p-4 text-center">
            <h2 className="text-xl font-semibold">Votre billet</h2>
            {reservation.arrivedAt ? (
              <p className="mt-2">Billet utilisé le {formatInstant(reservation.arrivedAt)}.</p>
            ) : (
              <>
                <div className="mx-auto mt-3 max-w-60"><QrCode text={getTicketUrl(publicId)} label="QR code de votre billet" /></div>
                <p className="mt-2">Présentez ce QR code à votre arrivée. Un seul billet suffit pour tout le groupe.</p>
                <a href={`/reservation/${publicId}/billet`} target="_blank" className="mt-4 inline-block pressable rounded-md bg-bark px-6 py-3 text-white hover:bg-bark-dark">
                  Ouvrir le billet (PDF)
                </a>
              </>
            )}
          </div>
        )}
        {invitationTexts && (
          <div className="rounded-md bg-meadow-light p-4 text-center">
            <p>{invitationTexts.reservation_text}</p>
            <Link href={`/reservation/${publicId}/invitations`} className="mt-3 inline-block pressable rounded-md bg-bark px-6 py-3 text-white hover:bg-bark-dark">
              {invitationTexts.reservation_button}
            </Link>
          </div>
        )}
        <ReservationSummary reservation={reservation} ageBands={await listAgeBands(getPool())} />
        {invoice && invoice.status === "issued" && (
          <div className="rounded-md border border-bark p-4">
            <h2 className="text-xl font-semibold">Facture {invoice.number}</h2>
            <p className="mt-2">
              {isInvoicePaid
                ? "Votre paiement est arrivé, merci."
                : `${formatPrice(invoice.amountCents)}, payable jusqu'au ${formatDate(invoice.dueOn)}. Elle est aussi jointe au courriel de confirmation.`}
            </p>
            <a href={`/reservation/${publicId}/facture`} target="_blank" className="mt-3 inline-block pressable rounded-md bg-bark px-6 py-3 text-white hover:bg-bark-dark">
              Ouvrir la facture (PDF)
            </a>
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          {refusal === null && (
            <Link href={`/reservation/${publicId}/deplacer`} className="pressable rounded-md bg-bark px-6 py-3 text-white hover:bg-bark-dark">
              {isConfirmed ? "Déplacer ma réservation" : "Choisir une nouvelle date"}
            </Link>
          )}
          {isConfirmed && (
            <>
              <a
                href={buildGoogleCalendarUrl(reservation)}
                target="_blank"
                rel="noopener noreferrer"
                className="pressable rounded-md border border-bark px-6 py-3 text-bark hover:bg-bark hover:text-white"
              >
                Ajouter à Google Agenda
              </a>
              <a href={`/reservation/${publicId}/agenda.ics`} className="pressable rounded-md border border-bark px-6 py-3 text-bark hover:bg-bark hover:text-white">
                Autre agenda (Apple, Outlook…)
              </a>
            </>
          )}
        </div>
        {isConfirmed && refusal === null && <p className="text-sm">Vous pouvez la déplacer une seule fois, jusqu&apos;à {settings.moveNoticeHours} h avant.</p>}
        {refusal !== null && MOVE_REFUSALS[refusal] && (
          <p className="text-sm">{MOVE_REFUSALS[refusal]} {refusal === "by_farm" ? `${FARM.phone} ou ${FARM.email}` : `Pour toute question : ${FARM.phone}`}.</p>
        )}
        {reservation.status === "released" && (
          <Link href={`/${reservation.slug}`} className="inline-block pressable rounded-md bg-bark px-6 py-3 text-white hover:bg-bark-dark">
            Choisir un créneau
          </Link>
        )}
      </section>
    </div>
  );
}
