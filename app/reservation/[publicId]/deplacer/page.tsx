import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { MoveForm } from "@/components/move-form";
import { getSettings } from "@/lib/booking/calendar";
import { countPeople } from "@/lib/booking/pricing";
import { getMoveRefusal } from "@/lib/booking/reservations";
import type { Reservation } from "@/lib/booking/reservations";
import { farmToday } from "@/lib/booking/time";
import { getPool } from "@/lib/db/pool";
import { formatDate, formatTime } from "@/lib/format";
import { getOwnedReservation } from "@/lib/owned-reservation";

export const instant = false;
export const metadata: Metadata = { title: "Nouvelle date", robots: { index: false } };

/**
 * Page to choose another date for a reservation.
 *
 * Args :
 * params (Promise): public identifier of the reservation.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function MovePage({ params }: PageProps<"/reservation/[publicId]/deplacer">) {
  await connection();
  const { publicId } = await params;
  const reservation: Reservation | null = await getOwnedReservation(publicId);
  const now = new Date();
  // The reservation page handles the login and explains a refusal
  if (!reservation || getMoveRefusal(reservation, await getSettings(getPool()), now) !== null) {
    redirect(`/reservation/${encodeURIComponent(publicId)}`);
  }
  const { status, title, date, startMinute, endMinute, slug, isSession, party } = reservation;

  return (
    <div className="mx-auto max-w-2xl px-4 pt-10">
      <h1 className="text-4xl font-semibold text-bark-dark">Choisir une nouvelle date</h1>
      <section className="mt-6 space-y-6 rounded-lg bg-white p-6 shadow-xl sm:p-8">
        <div className="rounded-md bg-meadow-light p-4">
          <p><strong>{title}</strong>, {status === "confirmed" ? "actuellement" : "annulée"} le {formatDate(date)} de {formatTime(startMinute)} à {formatTime(endMinute)}.</p>
          <p className="mt-2 text-sm">
            La durée, le groupe et le prix ne changent pas.
            {status === "confirmed" && " Vous ne pourrez plus la déplacer ensuite."}
          </p>
        </div>
        <MoveForm publicId={publicId} slug={slug} durationMinutes={endMinute - startMinute} today={farmToday(now)} sessionPeople={isSession ? countPeople(party) : null} />
        <Link href={`/reservation/${publicId}`} className="inline-block text-bark underline">Retour sans changer</Link>
      </section>
    </div>
  );
}
