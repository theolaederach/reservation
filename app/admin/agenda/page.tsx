import type { Metadata } from "next";
import { connection } from "next/server";
import { addCalendarEntry, deleteCalendarEntry } from "@/app/admin/actions";
import { AdminForm } from "@/components/admin/admin-form";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { Field } from "@/components/admin/fields";
import { listEntries } from "@/lib/admin/calendar";
import type { CalendarEntry, EntryKind } from "@/lib/admin/calendar";
import { requireAdmin } from "@/lib/admin-session";
import { farmToday } from "@/lib/booking/time";
import { getPool } from "@/lib/db/pool";
import { formatDate, formatTime } from "@/lib/format";

export const instant = false;
export const metadata: Metadata = { title: "Agenda", robots: { index: false } };

const SECTIONS: { kind: EntryKind; title: string; help: string; submitLabel: string }[] = [
  { kind: "blocks", title: "Créneaux bloqués", help: "Par exemple un rendez-vous Calendly. Les 30 minutes de marge s'ajoutent avant et après.", submitLabel: "Bloquer" },
  { kind: "closures", title: "Jours fermés", help: "Aucune réservation en ligne pendant ces jours, premier et dernier compris.", submitLabel: "Fermer ces jours" },
  { kind: "special_hours", title: "Horaires spéciaux", help: "Ils remplacent tous les horaires habituels de la date. Ajoutez une ligne par plage, par exemple le matin puis l'après-midi.", submitLabel: "Ajouter la plage" },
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
 * Exceptions of the calendar: blocked slots, closed days and special hours.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminAgendaPage() {
  await connection();
  await requireAdmin();
  const today: string = farmToday(new Date());
  const lists: CalendarEntry[][] = await Promise.all(SECTIONS.map(({ kind }) => listEntries(getPool(), kind, today)));

  return (
    <AdminPage title="Agenda">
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
              {kind !== "special_hours" && (
                <Field label={kind === "closures" ? "Motif" : "Motif (facultatif)"} name="label" maxLength={120} required={kind === "closures"} />
              )}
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
    </AdminPage>
  );
}
