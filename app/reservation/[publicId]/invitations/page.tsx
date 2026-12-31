import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { InvitationForm } from "@/components/invitation-form";
import type { Reservation } from "@/lib/booking/reservations";
import { farmToday } from "@/lib/booking/time";
import { getPool } from "@/lib/db/pool";
import { formatDate, formatTime } from "@/lib/format";
import { hasInvitations, shortenOption, suggestPhotos } from "@/lib/invitations/content";
import type { InvitationPhoto } from "@/lib/invitations/content";
import { getInvitationTexts, listInvitationPhotos } from "@/lib/invitations/gallery";
import type { InvitationTexts } from "@/lib/invitations/texts";
import { invitationLoginPath } from "@/lib/next-path";
import { getOwnedReservation } from "@/lib/owned-reservation";
import { getCurrentCustomer } from "@/lib/session-cookie";

export const instant = false;
export const metadata: Metadata = { title: "Invitations", robots: { index: false } };

/**
 * Page where a customer fills in the invitations to a birthday.
 *
 * Args :
 * params (Promise): public identifier of the reservation.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function InvitationsPage({ params }: PageProps<"/reservation/[publicId]/invitations">) {
  await connection();
  const { publicId } = await params;
  // The button of the email also opens on a device that is not signed in yet
  if (!(await getCurrentCustomer())) redirect(invitationLoginPath(publicId));
  const reservation: Reservation | null = await getOwnedReservation(publicId);
  const now = new Date();
  // The reservation page explains the state of the reservation
  if (!reservation || !hasInvitations(reservation, now)) redirect(`/reservation/${encodeURIComponent(publicId)}`);
  const texts: InvitationTexts = await getInvitationTexts(getPool());
  const photos: InvitationPhoto[] = await listInvitationPhotos(getPool(), reservation.id);
  const { date, startMinute, endMinute, options, contact } = reservation;

  return (
    <div className="mx-auto max-w-2xl px-4 pt-10">
      <h1 className="text-4xl font-semibold text-bark-dark">{texts.page_title}</h1>
      <section className="mt-6 space-y-6 rounded-lg bg-white p-6 shadow-xl sm:p-8">
        <p>{texts.page_intro}</p>
        <div className="rounded-md bg-meadow-light p-4">
          <p className="font-bold">{formatDate(date)}, {formatTime(startMinute)} à {formatTime(endMinute)}</p>
          {options.length > 0 && <p className="mt-1">{texts.card_programme} : {options.map(shortenOption).join(", ")}</p>}
        </div>
        <InvitationForm
          action={`/reservation/${publicId}/invitations/pdf`}
          photos={photos}
          initialPhotoIds={suggestPhotos(photos)}
          message={texts.card_message}
          phone={contact?.phone ?? ""}
          today={farmToday(now)}
          partyDate={date}
          privacyText={texts.page_privacy}
          printText={texts.page_print}
          submitLabel={texts.page_submit}
        />
        <Link href={`/reservation/${publicId}`} className="inline-block text-bark underline">Retour à ma réservation</Link>
      </section>
    </div>
  );
}
