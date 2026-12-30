import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { INPUT_STYLE } from "@/components/admin/fields";
import { Pagination } from "@/components/admin/pagination";
import { TicketScanner } from "@/components/admin/ticket-scanner";
import { LINE_STYLES, StatusBadge } from "@/components/status-badge";
import { describePayment, describeState } from "@/lib/admin/labels";
import { readPageNumber } from "@/lib/admin/pages";
import { listReservations } from "@/lib/admin/reservations";
import type { ListView } from "@/lib/admin/reservations";
import { requireAdmin } from "@/lib/admin-session";
import { farmToday } from "@/lib/booking/time";
import { getPool } from "@/lib/db/pool";
import { formatCount, formatDate, formatInstant, formatPrice, formatTime } from "@/lib/format";

export const instant = false;
export const metadata: Metadata = { title: "Réservations", robots: { index: false } };

const VIEWS: [ListView, string][] = [["all", "Toutes"], ["upcoming", "À venir"], ["todo", "À traiter"], ["past", "Passées"], ["cancelled", "Annulées"]];

/**
 * List of reservations.
 *
 * Args :
 * searchParams (Promise): chosen group, search text and page.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminReservationsPage({ searchParams }: PageProps<"/admin">) {
  await connection();
  await requireAdmin();
  const query = await searchParams;
  const search: string = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const view: ListView = VIEWS.find(([code]) => code === query.vue)?.[0] ?? "all";
  const now = new Date();
  const today: string = farmToday(now);
  const { lines, total, page, pageCount } = await listReservations(getPool(), view, search, now, readPageNumber(query.page));
  const todoCount: number = (await listReservations(getPool(), "todo", "", now)).total;

  return (
    <AdminPage title="Réservations">
      <Card title="Contrôler un billet">
        <TicketScanner />
      </Card>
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
        <p className="mb-4 text-sm">{total === 0 ? "Aucune réservation." : `${formatCount(total, "réservation")}, ${view === "upcoming" && !search ? "de la plus proche à la plus lointaine" : "de la plus récente à la plus ancienne"}.`}</p>
        <ul className="space-y-2">
          {lines.map((line) => (
            <li key={line.publicId}>
              <Link href={`/admin/reservations/${line.publicId}`} className={`grid gap-1 rounded border-l-8 px-3 py-3 sm:grid-cols-[14rem_1fr_12rem] ${LINE_STYLES[describeState(line, today).tone]}`}>
                <span>
                  <strong className="block">{formatDate(line.date)}</strong>
                  {formatTime(line.startMinute)} à {formatTime(line.endMinute)}
                </span>
                <span>
                  <strong className="block">{line.title}</strong>
                  <span className="break-words">{line.name || "Sans nom"}, {line.people} pers.{line.phone && `, ${line.phone}`}</span>
                </span>
                <span className="text-sm sm:text-right">
                  <StatusBadge {...describeState(line, today)} />
                  <span className="mt-1 block">{formatPrice(line.priceCents)}, {describePayment(line.payment, line.hasVoucher, line.audience)}</span>
                  {line.arrivedAt && <span className="mt-1 block font-bold">Arrivé le {formatInstant(line.arrivedAt)}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <Pagination path="/admin" filters={search ? { q: search } : { vue: view }} page={page} pageCount={pageCount} />
      </Card>
    </AdminPage>
  );
}
