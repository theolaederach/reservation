import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { signOut } from "@/app/reservation/verification-actions";
import { LoginForm } from "@/components/login-form";
import type { Customer } from "@/lib/auth/sessions";
import { listCustomerReservations } from "@/lib/booking/reservations";
import type { CustomerReservation } from "@/lib/booking/reservations";
import { farmToday } from "@/lib/booking/time";
import { getPool } from "@/lib/db/pool";
import { formatDate, formatPrice, formatTime } from "@/lib/format";
import { readNextPath } from "@/lib/next-path";
import { getCurrentCustomer } from "@/lib/session-cookie";
import { describeVoucherState } from "@/lib/vouchers/labels";
import type { Voucher } from "@/lib/vouchers/lookup";
import { listCustomerVouchers } from "@/lib/vouchers/purchase";

export const instant = false;
export const metadata: Metadata = { title: "Mes réservations", robots: { index: false } };

/**
 * Customer area: login, then the list of reservations and vouchers.
 *
 * Args :
 * searchParams (Promise): reservation or voucher to open after the login.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function CustomerPage({ searchParams }: PageProps<"/mes-reservations">) {
  await connection();
  const customer: Customer | null = await getCurrentCustomer();
  const { suite } = await searchParams;
  const nextPath: string | null = readNextPath(suite);
  if (!customer) {
    return (
      <div className="mx-auto max-w-md px-4 pt-10">
        <h1 className="text-4xl font-semibold text-bark-dark">Mes réservations</h1>
        <div className="mt-6 rounded-lg bg-white p-6 shadow-xl sm:p-8">
          <LoginForm next={nextPath && typeof suite === "string" ? suite : null} />
        </div>
      </div>
    );
  }

  // Right after the login, the next page may still see a visitor and send them here
  if (nextPath) redirect(nextPath);

  const all: CustomerReservation[] = await listCustomerReservations(getPool(), customer.id);
  const vouchers: Voucher[] = await listCustomerVouchers(getPool(), customer.id);
  const today: string = farmToday(new Date());
  const isComing = (item: CustomerReservation): boolean =>
    ["confirmed", "awaiting_payment"].includes(item.status) && item.date >= today;
  const sections: [string, CustomerReservation[]][] = [
    ["Nouvelle date à choisir", all.filter((item) => item.status === "to_reschedule")],
    ["À venir", all.filter(isComing).reverse()],
    ["Passées et annulées", all.filter((item) => item.status !== "to_reschedule" && !isComing(item))],
  ];

  return (
    <div className="mx-auto max-w-2xl px-4 pt-10">
      <h1 className="text-4xl font-semibold text-bark-dark">Mes réservations</h1>
      <form action={signOut} className="mt-4 flex flex-wrap justify-between gap-2">
        <span className="break-all">Connecté avec {customer.email}</span>
        <button type="submit" className="underline">Se déconnecter</button>
      </form>
      {all.length === 0 && (
        <p className="mt-6 rounded-lg bg-white p-6 shadow-xl">
          Aucune réservation pour le moment. <Link href="/#activites" className="font-bold underline">Voir les activités</Link>
        </p>
      )}
      {sections.filter(([, items]) => items.length > 0).map(([title, items]) => (
        <section key={title} className="mt-6 rounded-lg bg-white p-6 shadow-xl">
          <h2 className="text-2xl font-semibold">{title}</h2>
          <ul className="mt-2 divide-y divide-bark/20">
            {items.map((item) => (
              <li key={item.publicId}>
                <Link href={`/reservation/${item.publicId}`} className="flex flex-wrap justify-between gap-2 rounded px-2 py-3 hover:bg-meadow-light">
                  <span>
                    <strong className="block">{item.title}</strong>
                    {formatDate(item.date)}, {formatTime(item.startMinute)} à {formatTime(item.endMinute)}
                  </span>
                  <span>
                    {formatPrice(item.priceCents)}
                    {item.status === "cancelled" && ", annulée"}
                    {item.status === "awaiting_payment" && ", paiement en cours"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {vouchers.length > 0 && (
        <section className="mt-6 rounded-lg bg-white p-6 shadow-xl">
          <h2 className="text-2xl font-semibold">Mes bons achetés</h2>
          <ul className="mt-2 divide-y divide-bark/20">
            {vouchers.map((voucher) => (
              <li key={voucher.publicId}>
                <Link href={`/bons/${voucher.publicId}`} className="flex flex-wrap justify-between gap-2 rounded px-2 py-3 hover:bg-meadow-light">
                  <span>
                    <strong className="block">{voucher.activity?.title ?? `Réduction de ${formatPrice(voucher.valueCents)}`}</strong>
                    {voucher.code ?? "Paiement en cours"}
                  </span>
                  <span>{describeVoucherState(voucher)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
