import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { INPUT_STYLE } from "@/components/admin/fields";
import { describePayment, STATUS_LABELS } from "@/lib/admin/labels";
import { listReservations } from "@/lib/admin/reservations";
import type { ListView, ReservationLine } from "@/lib/admin/reservations";
import { requireAdmin } from "@/lib/admin-session";
import { getPool } from "@/lib/db/pool";
import { formatDate, formatPrice, formatTime } from "@/lib/format";

export const instant = false;
export const metadata: Metadata = { title: "Réservations", robots: { index: false } };

const VIEWS: [ListView, string][] = [["upcoming", "À venir"], ["todo", "À traiter"], ["past", "Passées"], ["cancelled", "Annulées"]];

/**
 * List of reservations.
 *
 * Args :
 * searchParams (Promise): chosen group and search text.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminReservationsPage({ searchParams }: PageProps<"/admin">) {
  await connection();
  await requireAdmin();
  const query = await searchParams;
  const search: string = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const view: ListView = VIEWS.find(([code]) => code === query.vue)?.[0] ?? "upcoming";
  const lines: ReservationLine[] = await listReservations(getPool(), view, search);
  const todoCount: number = (await listReservations(getPool(), "todo")).length;

  return (
    <AdminPage title="Réservations">
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <nav aria-label="Filtrer" className="flex flex-wrap gap-2 text-sm">
            {VIEWS.map(([code, label]) => (
              <Link
                key={code}
                href={`/admin?vue=${code}`}
                aria-current={!search && code === view ? "page" : undefined}
                className="pressable rounded-md border border-bark px-3 py-2 aria-[current=page]:bg-bark aria-[current=page]:text-white"
              >
                {label}{code === "todo" && todoCount > 0 ? ` (${todoCount})` : ""}
              </Link>
            ))}
          </nav>
          <form action="/admin" className="flex items-end gap-2">
            <label className="text-sm font-bold">
              Nom, courriel ou téléphone
              <input type="search" name="q" defaultValue={search} className={`${INPUT_STYLE} font-normal`} />
            </label>
            <button type="submit" className="pressable rounded-md bg-bark px-4 py-2 text-white hover:bg-bark-dark">Chercher</button>
          </form>
        </div>
      </Card>
      <Card title={search ? `Résultats pour « ${search} »` : undefined}>
        {lines.length === 0 && <p>Aucune réservation.</p>}
        <ul className="divide-y divide-bark/20">
          {lines.map((line) => (
            <li key={line.publicId}>
              <Link href={`/admin/reservations/${line.publicId}`} className="grid gap-1 rounded px-2 py-3 hover:bg-meadow-light sm:grid-cols-[14rem_1fr_12rem]">
                <span>
                  <strong className="block">{formatDate(line.date)}</strong>
                  {formatTime(line.startMinute)} à {formatTime(line.endMinute)}
                </span>
                <span>
                  <strong className="block">{line.title}</strong>
                  <span className="break-words">{line.name || "Sans nom"}, {line.people} pers.{line.phone && `, ${line.phone}`}</span>
                </span>
                <span className="text-sm sm:text-right">
                  <strong className="block">{STATUS_LABELS[line.status]}</strong>
                  {formatPrice(line.priceCents)}, {describePayment(line.payment)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        {lines.length === 200 && <p className="mt-4 text-sm">Seules les 200 premières sont affichées. Utilisez la recherche.</p>}
      </Card>
    </AdminPage>
  );
}
