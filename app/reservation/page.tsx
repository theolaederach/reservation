import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { giveUpSlot } from "@/app/reservation/actions";
import { Countdown } from "@/components/countdown";
import { getActiveHold } from "@/lib/booking/reservations";
import type { ActiveHold } from "@/lib/booking/reservations";
import { listAgeBands } from "@/lib/content/activities";
import type { AgeBand } from "@/lib/content/activities";
import { getPool } from "@/lib/db/pool";
import { formatDate, formatPrice, formatTime } from "@/lib/format";
import { readHolderToken } from "@/lib/holder-cookie";

export const instant = false;
export const metadata: Metadata = { title: "Votre réservation", robots: { index: false } };

/**
 * Summary of the slot held by this browser.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function ReservationPage() {
  // The remaining time must be computed for each visit
  await connection();
  const token: string | null = await readHolderToken();
  const now = new Date();
  const hold: ActiveHold | null = token ? await getActiveHold(getPool(), token, now) : null;

  if (!hold) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-24 text-center">
        <h1 className="text-4xl font-semibold text-bark-dark">Aucun créneau réservé</h1>
        <p className="mt-4">Le délai de 15 minutes est peut-être écoulé. Choisissez à nouveau une activité et une heure.</p>
        <Link href="/#activites" className="mt-8 inline-block rounded-md bg-bark px-6 py-3 text-white hover:bg-bark-dark">
          Voir les activités
        </Link>
      </div>
    );
  }

  const bands: AgeBand[] = await listAgeBands(getPool());
  const group: string = bands
    .filter((band) => hold.party[band.code] > 0)
    .map((band) => `${band.label} : ${hold.party[band.code]}`)
    .join(", ");
  const rows: [string, string][] = [
    ["Activité", hold.title],
    ["Date", formatDate(hold.date)],
    ["Heure", `${formatTime(hold.startMinute)} à ${formatTime(hold.endMinute)}`],
    ["Groupe", group],
  ];
  if (hold.options.length > 0) rows.push(["Programme", hold.options.join(", ")]);
  rows.push(["Total", formatPrice(hold.priceCents)]);

  return (
    <div className="mx-auto max-w-2xl px-4 pt-10">
      <h1 className="text-4xl font-semibold text-bark-dark">Votre réservation</h1>
      <section className="mt-6 rounded-lg bg-white p-6 shadow-xl sm:p-8">
        <p className="rounded-md bg-meadow-light p-4">
          Ce créneau est bloqué pour vous pendant encore{" "}
          <Countdown key={hold.publicId} seconds={Math.max(1, Math.ceil((hold.expiresAt.getTime() - now.getTime()) / 1000))} />.
        </p>
        <dl className="mt-6 divide-y divide-bark/20">
          {rows.map(([label, value]) => (
            <div key={label} className="grid gap-1 py-3 sm:grid-cols-[8rem_1fr]">
              <dt className="font-bold">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-6 rounded-md border border-dashed border-bark p-4 text-sm">
          Site en développement : la vérification du courriel et le paiement ne sont pas encore disponibles.
        </p>
        <form action={giveUpSlot.bind(null, hold.slug)} className="mt-6">
          <button type="submit" className="rounded-md border border-bark px-6 py-2.5 text-bark hover:bg-bark hover:text-white">
            Libérer ce créneau
          </button>
        </form>
      </section>
    </div>
  );
}
