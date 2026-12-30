import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { isInvoiced } from "@/lib/booking/groups";
import { listSpecialPeriods } from "@/lib/booking/special-periods";
import type { SpecialPeriod } from "@/lib/booking/special-periods";
import { farmToday } from "@/lib/booking/time";
import { describeWeek, listActivities, listOpeningDays } from "@/lib/content/activities";
import type { ActivitySummary, OpeningDay } from "@/lib/content/activities";
import { getPool } from "@/lib/db/pool";
import { FARM } from "@/lib/farm";
import { formatDate } from "@/lib/format";

// The content comes from the database on every visit, so admin changes show at once
export const instant = false;

/**
 * Cards of activities, each with a link to its booking page.
 *
 * Args :
 * activities (ActivitySummary[]): activities to show.
 * columns (string): classes that set the number of columns.
 *
 * Return :
 * The list (JSX.Element)
 */
function ActivityGrid({ activities, columns }: { activities: ActivitySummary[]; columns: string }) {
  return (
    <ul className={`grid gap-x-8 gap-y-14 ${columns}`}>
      {activities.map((activity) => (
        <li key={activity.id} className="flex flex-col items-center text-center">
          {activity.photoUrl && (
            <Image
              src={activity.photoUrl}
              alt=""
              width={520}
              height={520}
              className="size-56 rounded-full object-cover"
            />
          )}
          <h3 className="mt-5 text-2xl font-semibold text-bark-dark">{activity.title}</h3>
          <p className="mb-5 mt-2 max-w-xs">{activity.summary}</p>
          <Link href={`/${activity.slug}`} className="mt-auto pressable rounded-md bg-bark px-6 py-2.5 text-white hover:bg-bark-dark">
            Réserver<span className="sr-only"> : {activity.title}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * Home page: purpose of the site, activities and opening hours.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function HomePage() {
  await connection();
  const activities: ActivitySummary[] = await listActivities(getPool());
  const groupActivities: ActivitySummary[] = activities.filter((activity) => isInvoiced(activity.audience));
  const openingDays: OpeningDay[] = await listOpeningDays(getPool());
  // Announce hours of the whole farm that apply now or within a month
  const now = new Date();
  const nextMonth: string = farmToday(new Date(now.getTime() + 30 * 86_400_000));
  const specialPeriods: SpecialPeriod[] = (await listSpecialPeriods(getPool(), farmToday(now), nextMonth))
    .filter((period) => period.activityIds === null);

  return (
    <>
      <section className="relative isolate -mt-24 bg-black px-4 pb-20 pt-44 text-center text-white">
        <Image src={FARM.coverUrl} alt="" fill priority sizes="100vw" className="-z-10 object-cover opacity-45" />
        <h1 className="text-4xl sm:text-6xl">Réservez votre activité</h1>
        <p className="mx-auto mt-8 max-w-2xl text-lg sm:text-xl">
          Choisissez une activité, un jour et une heure, puis payez en ligne. Votre créneau reste bloqué pendant que vous
          terminez la réservation.
        </p>
        <a href="#activites" className="mt-10 inline-block pressable rounded-md bg-bark px-8 py-4 text-lg hover:bg-bark-dark">
          Voir les activités
        </a>
      </section>

      <section id="activites" className="mx-auto max-w-6xl px-4 py-16">
        <h2 className="sr-only">Activités</h2>
        <ActivityGrid activities={activities.filter((activity) => !isInvoiced(activity.audience))} columns="sm:grid-cols-2 lg:grid-cols-3" />
      </section>

      {groupActivities.length > 0 && (
        <section id="ecoles" className="mx-auto max-w-6xl px-4 pb-16">
          <h2 className="text-center text-3xl font-semibold text-bark-dark">Écoles et groupes d&apos;enfants</h2>
          <p className="mx-auto mb-10 mt-3 max-w-2xl text-center">
            Réservez en ligne, payez après la visite avec une facture. Les accompagnants participent gratuitement.
          </p>
          <ActivityGrid activities={groupActivities} columns={groupActivities.length > 1 ? "mx-auto max-w-4xl sm:grid-cols-2" : ""} />
        </section>
      )}

      <section className="mx-auto max-w-6xl px-4">
        <div className="grid shadow-xl md:grid-cols-2">
          <div className="bg-forest p-8 text-white sm:p-10">
            <h2 className="text-2xl">Horaires</h2>
            <dl className="mt-4 space-y-2">
              {openingDays.map((day) => (
                <div key={day.weekday}>
                  <dt className="font-bold">{day.weekday}</dt>
                  <dd>{day.hours}</dd>
                </div>
              ))}
            </dl>
            {specialPeriods.map((period) => (
              <div key={period.id} className="mt-6 border-t border-white/40 pt-4">
                <h3 className="text-lg font-bold">{period.label || "Horaires spéciaux"}</h3>
                <p>
                  {period.dateFrom === period.dateTo
                    ? formatDate(period.dateFrom)
                    : `Du ${formatDate(period.dateFrom)} au ${formatDate(period.dateTo)}`}
                </p>
                <ul>
                  {describeWeek(period.week).map((day) => <li key={day.weekday}>{day.weekday} : {day.hours}</li>)}
                </ul>
              </div>
            ))}
            <p className="mt-4">Les horaires peuvent changer durant les vacances. Le calendrier de réservation est toujours à jour.</p>
          </div>
          <div className="bg-white p-8 sm:p-10">
            <h2 className="text-2xl">Groupe ou événement spécial</h2>
            <p className="mt-4">
              Vous êtes 21 personnes ou plus, ou vous préparez un événement particulier ? Contactez-nous, nous
              l&apos;organiserons avec vous.
            </p>
            <a href="#contact" className="mt-6 inline-block pressable rounded-md border border-bark px-6 py-2.5 text-bark hover:bg-bark hover:text-white">
              Nous contacter
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
