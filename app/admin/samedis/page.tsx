import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { addSaturday, removeSaturday, saveSaturdayNote } from "@/app/admin/samedis/actions";
import { AdminForm } from "@/components/admin/admin-form";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { Field } from "@/components/admin/fields";
import { LINE_STYLES, StatusBadge } from "@/components/status-badge";
import { describeSession } from "@/lib/admin/labels";
import { getSessionActivity } from "@/lib/admin/sessions";
import type { SessionActivity } from "@/lib/admin/sessions";
import { requireAdmin } from "@/lib/admin-session";
import { listSessions } from "@/lib/booking/sessions";
import type { Session } from "@/lib/booking/sessions";
import { addDays, farmToday, isoWeekday } from "@/lib/booking/time";
import { getPool } from "@/lib/db/pool";
import { formatCount, formatDate } from "@/lib/format";

export const instant = false;
export const metadata: Metadata = { title: "Samedis matin", robots: { index: false } };

/**
 * Saturdays of the shared activity, with their families and seats.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminSaturdaysPage() {
  await connection();
  await requireAdmin();
  const now = new Date();
  const today: string = farmToday(now);
  // The date field counts its steps of 7 days from this Saturday
  const nextSaturday: string = addDays(today, (6 - isoWeekday(today) + 7) % 7);
  const activity: SessionActivity | null = await getSessionActivity(getPool());
  const sessions: Session[] = await listSessions(getPool(), [today, "9999-12-31"], now);

  return (
    <AdminPage title="Samedis matin">
      {activity && (
        <Card title={activity.title}>
          <div className="space-y-2 text-sm">
            {!activity.isActive && <p className="font-bold">La page de l&apos;activité est masquée : les clients ne peuvent pas encore s&apos;inscrire.</p>}
            <p>
              Les samedis de cette liste, de 9h30 à 11h30, sont réservés à cette activité. Les autres commencent dès 13h30, même
              si personne ne s&apos;inscrit.
            </p>
            <p><Link href={`/admin/activites/${activity.id}`} className="underline">Modifier les textes, la photo, les tarifs et le nombre de places</Link></p>
          </div>
        </Card>
      )}
      <Card title="Ajouter un samedi">
        <AdminForm action={addSaturday} submitLabel="Ajouter ce samedi">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Samedi" name="date" type="date" min={nextSaturday} step={7} required />
            <Field label="Remarque pour les clients (facultatif)" name="note" maxLength={120} placeholder="Avec les poussins" />
          </div>
        </AdminForm>
      </Card>
      <Card title="Samedis à venir">
        {sessions.length === 0 && <p>Aucun samedi n&apos;est prévu.</p>}
        <ul className="space-y-2">
          {sessions.map((session) => (
            <li key={session.date} className={`space-y-3 rounded border-l-8 px-3 py-4 ${LINE_STYLES[describeSession(session).tone]}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 break-words">
                  <p className="font-bold first-letter:uppercase">{formatDate(session.date)}</p>
                  <StatusBadge {...describeSession(session)} />
                  <p className="text-sm">
                    {session.seatsTaken} / {session.capacity} places prises, {formatCount(session.families, "famille")}
                  </p>
                  {session.note && <p className="text-sm">{session.note}</p>}
                  {session.isSuspended && (
                    <p className="text-sm font-bold text-red-900">Inscriptions suspendues : un jour fermé ou un blocage de l&apos;agenda touche cette matinée.</p>
                  )}
                </div>
                {session.families === 0 && (
                  <AdminForm action={removeSaturday.bind(null, session.date)} submitLabel="Retirer" confirmation="Retirer ce samedi et rouvrir la matinée aux autres activités ?" isDiscreet />
                )}
              </div>
              <details>
                <summary className="cursor-pointer text-sm font-bold underline">Modifier la remarque</summary>
                <div className="mt-4">
                  <AdminForm action={saveSaturdayNote.bind(null, session.date)} submitLabel="Enregistrer la remarque" keepsValues>
                    <Field label="Remarque pour les clients (facultatif)" name="note" maxLength={120} defaultValue={session.note} />
                  </AdminForm>
                </div>
              </details>
            </li>
          ))}
        </ul>
      </Card>
    </AdminPage>
  );
}
