import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { blockPeriod, unblockPeriod } from "@/app/admin/stages/actions";
import { AdminForm } from "@/components/admin/admin-form";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { Field } from "@/components/admin/fields";
import { YearView } from "@/components/stages/year-view";
import { requireAdmin } from "@/lib/admin-session";
import { farmToday } from "@/lib/booking/time";
import { getStagesPool } from "@/lib/db/stages-pool";
import { formatDate } from "@/lib/format";
import { DEFAULT_COLOR, listPeriods } from "@/lib/stages/periods";
import type { Period } from "@/lib/stages/periods";

export const instant = false;
export const metadata: Metadata = { title: "Périodes de stage", robots: { index: false } };

/**
 * Unavailable periods for internships: view of the year, list and new block.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminPeriodsPage() {
  await connection();
  await requireAdmin();
  const today: string = farmToday(new Date());
  // The view starts on the first day of this month
  const periods: Period[] = await listPeriods(getStagesPool(), `${today.slice(0, 7)}-01`);

  return (
    <AdminPage title="Périodes de stage">
      <Card title="Les 12 prochains mois">
        <YearView today={today} periods={periods} />
      </Card>
      <Card title="Périodes indisponibles">
        {periods.length === 0 && <p>Aucune période.</p>}
        <ul className="divide-y divide-bark/20">
          {periods.map((period) => (
            <li key={`${period.kind}-${period.id}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span className="flex min-w-0 gap-3">
                <span aria-hidden className="mt-1.5 size-3 shrink-0 rounded-sm" style={{ backgroundColor: period.color }} />
                <span className="min-w-0 break-words">
                  <strong className="block">{period.label}</strong>
                  Du {formatDate(period.start)} au {formatDate(period.end)}
                </span>
              </span>
              {period.kind === "blocked" ? (
                <AdminForm action={unblockPeriod.bind(null, period.id)} submitLabel="Supprimer" confirmation={`Supprimer la période « ${period.label} » ?`} isDiscreet />
              ) : (
                <Link href={`/admin/stages/${period.id}`} className="text-sm underline">Voir la candidature</Link>
              )}
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Bloquer une période">
        <AdminForm action={blockPeriod} submitLabel="Bloquer">
          <p className="rounded-md bg-meadow-light p-3 text-sm">
            Le libellé est <strong>visible par tous</strong> sur la page des candidatures : n&apos;y mettez aucun nom. Bloquer une
            période ici ne ferme pas les visites.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Libellé public" name="label" maxLength={255} placeholder="Vacances" required />
            <Field label="Couleur" name="color" type="color" defaultValue={DEFAULT_COLOR} style={{ height: "2.75rem" }} />
            <Field label="Premier jour" name="start" type="date" required />
            <Field label="Dernier jour" name="end" type="date" required />
          </div>
        </AdminForm>
      </Card>
    </AdminPage>
  );
}
