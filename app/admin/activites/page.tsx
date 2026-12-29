import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { addActivity } from "@/app/admin/content-actions";
import { ActivityFields } from "@/components/admin/activity-fields";
import { AdminForm } from "@/components/admin/admin-form";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { LINE_STYLES, StatusBadge } from "@/components/status-badge";
import { listAllActivities } from "@/lib/admin/activities";
import type { ActivityLine } from "@/lib/admin/activities";
import { requireAdmin } from "@/lib/admin-session";
import { getPool } from "@/lib/db/pool";

export const instant = false;
export const metadata: Metadata = { title: "Activités", robots: { index: false } };

/**
 * List of activities and creation of a new one.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminActivitiesPage() {
  await connection();
  await requireAdmin();
  const activities: ActivityLine[] = await listAllActivities(getPool());

  return (
    <AdminPage title="Activités">
      <Card>
        {activities.length === 0 && <p>Aucune activité.</p>}
        <ul className="space-y-2">
          {activities.map((activity) => (
            <li key={activity.id}>
              <Link href={`/admin/activites/${activity.id}`} className={`flex flex-wrap items-center justify-between gap-2 rounded border-l-8 px-3 py-3 ${LINE_STYLES[activity.isActive ? "good" : "muted"]}`}>
                <span className="min-w-0 break-words"><strong>{activity.title}</strong> <span className="text-sm">/{activity.slug}</span></span>
                <StatusBadge tone={activity.isActive ? "good" : "muted"} label={activity.isActive ? "En ligne" : "Masquée"} />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Nouvelle page">
        <p className="mb-4 text-sm">La page reste masquée. Vous ajoutez ensuite la photo et les tarifs, puis vous la publiez.</p>
        <AdminForm action={addActivity} submitLabel="Créer la page">
          <ActivityFields />
        </AdminForm>
      </Card>
    </AdminPage>
  );
}
