import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { Pagination } from "@/components/admin/pagination";
import { LINE_STYLES, StatusBadge } from "@/components/status-badge";
import { readPageNumber } from "@/lib/admin/pages";
import { requireAdmin } from "@/lib/admin-session";
import { toFarmTime } from "@/lib/booking/time";
import { getStagesPool } from "@/lib/db/stages-pool";
import { formatShortDate } from "@/lib/format";
import { APPLICATION_STATUS_LABELS, APPLICATION_TONES, countApplications, listApplications, STATUSES } from "@/lib/stages/applications";
import type { Status } from "@/lib/stages/applications";
import { countDays, describeDuration } from "@/lib/stages/validation";

export const instant = false;
export const metadata: Metadata = { title: "Stages", robots: { index: false } };

/**
 * List of internship applications.
 *
 * Args :
 * searchParams (Promise): chosen status and page.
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
  const { lines, page, pageCount } = await listApplications(getStagesPool(), status, readPageNumber(query.page));
  const all: number = counts.pending + counts.accepted + counts.rejected;
  const filters: [Status | null, string, number][] = [
    [null, "Toutes", all], ...STATUSES.map((code): [Status, string, number] => [code, APPLICATION_STATUS_LABELS[code], counts[code]]),
  ];

  return (
    <AdminPage title="Candidatures de stage">
      <Card>
        <nav aria-label="Filtrer" className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {filters.map(([code, label, count]) => (
            <Link
              key={label}
              href={code ? `/admin/stages?statut=${code}` : "/admin/stages"}
              aria-current={code === status ? "page" : undefined}
              className={`rounded border-l-8 px-4 py-3 aria-[current=page]:outline-2 aria-[current=page]:outline-bark ${code ? LINE_STYLES[APPLICATION_TONES[code]] : "border-bark bg-white shadow hover:bg-neutral-100"}`}
            >
              <strong className="block text-2xl">{count}</strong> {label}
            </Link>
          ))}
        </nav>
        {lines.length === 0 && <p>Aucune candidature.</p>}
        <ul className="space-y-2">
          {lines.map((line) => (
            <li key={line.id}>
              <Link href={`/admin/stages/${line.id}`} className={`grid gap-1 rounded border-l-8 px-3 py-3 sm:grid-cols-[1fr_1fr_10rem] ${LINE_STYLES[APPLICATION_TONES[line.status]]}`}>
                <span className="min-w-0 break-words">
                  <strong className="block">{line.firstName} {line.lastName}</strong>
                  {line.nationality}, {line.email}
                </span>
                <span>
                  <strong className="block">{formatShortDate(line.start)} au {formatShortDate(line.end)}</strong>
                  {describeDuration(countDays(line.start, line.end))}
                </span>
                <span className="text-sm sm:text-right">
                  <StatusBadge tone={APPLICATION_TONES[line.status]} label={APPLICATION_STATUS_LABELS[line.status]} />
                  <span className="mt-1 block">Reçue le {formatShortDate(toFarmTime(line.submittedAt).date)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <Pagination path="/admin/stages" filters={{ statut: status ?? "" }} page={page} pageCount={pageCount} />
      </Card>
    </AdminPage>
  );
}
