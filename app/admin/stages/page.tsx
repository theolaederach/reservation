import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { requireAdmin } from "@/lib/admin-session";
import { toFarmTime } from "@/lib/booking/time";
import { getStagesPool } from "@/lib/db/stages-pool";
import { formatShortDate } from "@/lib/format";
import { APPLICATION_STATUS_LABELS, countApplications, listApplications, STATUSES } from "@/lib/stages/applications";
import type { ApplicationLine, Status } from "@/lib/stages/applications";
import { countDays, describeDuration } from "@/lib/stages/validation";

export const instant = false;
export const metadata: Metadata = { title: "Stages", robots: { index: false } };

/**
 * List of internship applications.
 *
 * Args :
 * searchParams (Promise): chosen status.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminInternshipsPage({ searchParams }: PageProps<"/admin/stages">) {
  await connection();
  await requireAdmin();
  const query = await searchParams;
  const status: Status | null = STATUSES.find((code) => code === query.statut) ?? null;
  const counts: Record<Status, number> = await countApplications(getStagesPool());
  const lines: ApplicationLine[] = await listApplications(getStagesPool(), status);
  const total: number = counts.pending + counts.accepted + counts.rejected;
  const filters: [Status | null, string, number][] = [
    [null, "Toutes", total], ...STATUSES.map((code): [Status, string, number] => [code, APPLICATION_STATUS_LABELS[code], counts[code]]),
  ];

  return (
    <AdminPage title="Candidatures de stage">
      <Card>
        <nav aria-label="Filtrer" className="mb-4 flex flex-wrap gap-2 text-sm">
          {filters.map(([code, label, count]) => (
            <Link
              key={label}
              href={code ? `/admin/stages?statut=${code}` : "/admin/stages"}
              aria-current={code === status ? "page" : undefined}
              className="rounded-md border border-bark px-3 py-2 aria-[current=page]:bg-bark aria-[current=page]:text-white"
            >
              {label} ({count})
            </Link>
          ))}
        </nav>
        {lines.length === 0 && <p>Aucune candidature.</p>}
        <ul className="divide-y divide-bark/20">
          {lines.map((line) => (
            <li key={line.id}>
              <Link href={`/admin/stages/${line.id}`} className="grid gap-1 rounded px-2 py-3 hover:bg-meadow-light sm:grid-cols-[1fr_1fr_10rem]">
                <span className="min-w-0 break-words">
                  <strong className="block">{line.firstName} {line.lastName}</strong>
                  {line.nationality}, {line.email}
                </span>
                <span>
                  <strong className="block">{formatShortDate(line.start)} au {formatShortDate(line.end)}</strong>
                  {describeDuration(countDays(line.start, line.end))}
                </span>
                <span className="text-sm sm:text-right">
                  <strong className="block">{APPLICATION_STATUS_LABELS[line.status]}</strong>
                  Reçue le {formatShortDate(toFarmTime(line.submittedAt).date)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </AdminPage>
  );
}
