import type { Metadata } from "next";
import { connection } from "next/server";
import { addCalendarEntry, deleteCalendarEntry, syncCalendarNow } from "@/app/admin/actions";
import { AdminForm } from "@/components/admin/admin-form";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { Field } from "@/components/admin/fields";
import { SpecialPeriodForm } from "@/components/admin/special-period-form";
import { listAllActivities } from "@/lib/admin/activities";
import type { ActivityLine } from "@/lib/admin/activities";
import { getLastCalendarRead, listEntries, listOnlineBlocks } from "@/lib/admin/calendar";
import type { CalendarEntry, EntryKind, OnlineBlock } from "@/lib/admin/calendar";
import { getWeek } from "@/lib/admin/settings";
import { requireAdmin } from "@/lib/admin-session";
import type { Interval } from "@/lib/booking/slots";
import { listSpecialPeriods } from "@/lib/booking/special-periods";
import type { SpecialPeriod } from "@/lib/booking/special-periods";
import { farmToday, toFarmTime } from "@/lib/booking/time";
import type { FarmTime } from "@/lib/booking/time";
import { describeWeek } from "@/lib/content/activities";
import { getPool } from "@/lib/db/pool";
import { formatDate, formatTime } from "@/lib/format";

export const instant = false;
export const metadata: Metadata = { title: "Agenda", robots: { index: false } };

const SECTIONS: { kind: EntryKind; title: string; help: string; submitLabel: string }[] = [
  { kind: "blocks", title: "Créneaux bloqués", help: "Par exemple un rendez-vous Calendly. La marge habituelle s'ajoute avant et après.", submitLabel: "Bloquer" },
  { kind: "closures", title: "Jours fermés", help: "Aucune réservation en ligne pendant ces jours, premier et dernier compris.", submitLabel: "Fermer ces jours" },
];

/**
 * Describe an entry of the calendar.
 *
 * Args :
 * entry (CalendarEntry): entry to describe.
 *
 * Return :
 * The description (string)
 */
function describe(entry: CalendarEntry): string {
  let text: string = formatDate(entry.date);
  if (entry.dateTo !== entry.date) text = `Du ${text} au ${formatDate(entry.dateTo)}`;
  if (entry.startMinute !== null && entry.endMinute !== null) {
    text += `, ${formatTime(entry.startMinute)} à ${formatTime(entry.endMinute)}`;
  }
  return entry.label ? `${text} : ${entry.label}` : text;
}

/**
 * Describe a period blocked by an event of the online calendar.
 *
 * Args :
 * block (OnlineBlock): period to describe.
 *
 * Return :
 * The description (string)
 */
function describeOnline(block: OnlineBlock): string {
  const { date, dateTo, startMinute, endMinute, label } = block;
  if (date === dateTo || startMinute === null || endMinute === null) return describe({ id: 0, ...block });
  const text: string = `Du ${formatDate(date)}, ${formatTime(startMinute)}, au ${formatDate(dateTo)}, ${formatTime(endMinute)}`;
  return label ? `${text} : ${label}` : text;
}

/**
 * Name the activities affected by special hours.
 *
 * Args :
 * period (SpecialPeriod): period to describe.
 * activities (ActivityLine[]): every activity.
 *
 * Return :
 * The description (string)
 */
function describeActivities({ activityIds }: SpecialPeriod, activities: ActivityLine[]): string {
  if (activityIds === null) return "Toutes les activités";
  const titles: string[] = activities.filter((activity) => activityIds.includes(activity.id)).map((activity) => activity.title);
  return titles.length > 0 ? titles.join(", ") : "Aucune activité : celles qui étaient choisies ont été supprimées";
}

/**
 * Exceptions of the calendar: online events, blocked slots, closed days and special hours.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminAgendaPage() {
  await connection();
  await requireAdmin();
  const today: string = farmToday(new Date());
  const periods: SpecialPeriod[] = await listSpecialPeriods(getPool(), today, "9999-12-31");
  const activities: ActivityLine[] = await listAllActivities(getPool());
  const usualWeek: Interval[][] = await getWeek(getPool(), null);
  const lists: CalendarEntry[][] = await Promise.all(SECTIONS.map(({ kind }) => listEntries(getPool(), kind, today)));

  const isOnline: boolean = Boolean(process.env.CALDAV_URL);
  const onlineBlocks: OnlineBlock[] = await listOnlineBlocks(getPool(), today);
  const lastRead: Date | null = await getLastCalendarRead(getPool());
  const readAt: FarmTime | null = lastRead && toFarmTime(lastRead);

  return (
    <AdminPage title="Agenda">
      <Card title="Bloqué depuis l'agenda en ligne">
        {isOnline ? (
          <>
            <div className="mb-4 space-y-2 text-sm">
              <p>
                Un événement ajouté à la main dans l&apos;agenda des réservations bloque le site, au plus tard au prochain passage
                automatique, environ toutes les 15 minutes. Un événement « toute la journée » ferme le jour. Pour changer ou
                retirer un blocage, modifiez l&apos;événement dans l&apos;agenda.
              </p>
              <p>Déplacer une réservation copiée par le site ne change rien ici : utilisez la page de la réservation.</p>
              <p>{readAt ? `Dernière lecture complète : ${formatDate(readAt.date)} à ${formatTime(readAt.minute)}.` : "L'agenda n'a pas encore été lu."}</p>
            </div>
            <AdminForm action={syncCalendarNow} submitLabel="Synchroniser maintenant" />
          </>
        ) : (
          <p className="text-sm">Aucun agenda en ligne n&apos;est configuré sur le serveur.</p>
        )}
        <ul className="mt-6 divide-y divide-bark/20">
          {onlineBlocks.map((block) => (
            <li key={block.key} className="break-words py-3">
              {describeOnline(block)}
              {block.conflicts > 0 && (
                <strong className="block text-sm text-red-900">
                  Attention : {block.conflicts} réservation(s) sur cette période. Elles restent valables.
                </strong>
              )}
            </li>
          ))}
        </ul>
      </Card>
      {SECTIONS.map(({ kind, title, help, submitLabel }, index) => (
        <Card key={kind} title={title}>
          <p className="mb-4 text-sm">{help}</p>
          <AdminForm action={addCalendarEntry.bind(null, kind)} submitLabel={submitLabel}>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label={kind === "closures" ? "Premier jour" : "Date"} name="date" type="date" min={today} required />
              {kind === "closures" ? (
                <Field label="Dernier jour" name="dateTo" type="date" min={today} required />
              ) : (
                <>
                  <Field label="Début" name="start" type="time" required />
                  <Field label="Fin" name="end" type="time" required />
                </>
              )}
              <Field label={kind === "closures" ? "Motif" : "Motif (facultatif)"} name="label" maxLength={120} required={kind === "closures"} />
            </div>
          </AdminForm>
          <ul className="mt-6 divide-y divide-bark/20">
            {lists[index].map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="break-words">{describe(entry)}</span>
                <AdminForm action={deleteCalendarEntry.bind(null, kind, entry.id)} submitLabel="Supprimer" confirmation="Supprimer cette ligne ?" isDiscreet />
              </li>
            ))}
          </ul>
        </Card>
      ))}
      <Card title="Horaires spéciaux">
        <div className="mb-4 space-y-2 text-sm">
          <p>
            Du premier au dernier jour, cette semaine remplace les horaires habituels et les horaires propres des activités
            concernées. Un jour laissé vide est fermé. Pour une seule date, indiquez deux fois le même jour.
          </p>
          <p>
            L&apos;activité doit se terminer dans la plage : pour ne plus proposer les balades après 16h, cochez la balade et
            mettez 16:00 comme fin. Si deux périodes se recoupent, la plus courte l&apos;emporte.
          </p>
        </div>
        <SpecialPeriodForm activities={activities} usualWeek={usualWeek} />
        <ul className="mt-6 divide-y divide-bark/20">
          {periods.map((period) => (
            <li key={period.id} className="space-y-3 py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 break-words">
                  <p className="font-bold">
                    {describe({ id: period.id, date: period.dateFrom, dateTo: period.dateTo, startMinute: null, endMinute: null, label: period.label })}
                  </p>
                  <p className="text-sm">{describeActivities(period, activities)}</p>
                  <ul className="text-sm">
                    {describeWeek(period.week).map((day) => <li key={day.weekday}>{day.weekday} : {day.hours}</li>)}
                  </ul>
                </div>
                <AdminForm action={deleteCalendarEntry.bind(null, "special_periods", period.id)} submitLabel="Supprimer" confirmation="Supprimer ces horaires ?" isDiscreet />
              </div>
              <details>
                <summary className="cursor-pointer text-sm font-bold underline">Modifier</summary>
                <div className="mt-4">
                  <SpecialPeriodForm period={period} activities={activities} usualWeek={usualWeek} />
                </div>
              </details>
            </li>
          ))}
        </ul>
      </Card>
    </AdminPage>
  );
}
