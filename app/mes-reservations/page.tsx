import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { signOut } from "@/app/reservation/verification-actions";
import { LoginForm } from "@/components/login-form";
import { LINE_STYLES, StatusBadge } from "@/components/status-badge";
import { describeState } from "@/lib/admin/labels";
import type { Customer } from "@/lib/auth/sessions";
import { listCustomerReservations } from "@/lib/booking/reservations";
import type { CustomerReservation } from "@/lib/booking/reservations";
import { farmToday } from "@/lib/booking/time";
import { getPool } from "@/lib/db/pool";
import { formatDate, formatPrice, formatTime } from "@/lib/format";
import { readNextPath } from "@/lib/next-path";
import { getCurrentCustomer } from "@/lib/session-cookie";
import { describeVoucherState, getVoucherTone } from "@/lib/vouchers/labels";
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
  // The list does not read the payments, so an amount due at the farm is only on the page of the reservation
  const describe = (item: CustomerReservation) => {
    const state = describeState({ status: item.status, date: item.date, payment: null }, today);
    return item.status === "to_reschedule" ? { ...state, label: "Date à choisir" } : state;
  };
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
          <ul className="mt-3 space-y-2">
            {items.map((item) => (
              <li key={item.publicId}>
                <Link href={`/reservation/${item.publicId}`} className={`flex flex-wrap justify-between gap-2 rounded border-l-8 px-3 py-3 ${LINE_STYLES[describe(item).tone]}`}>
                  <span>
                    <strong className="block">{item.title}</strong>
                    {formatDate(item.date)}, {formatTime(item.startMinute)} à {formatTime(item.endMinute)}
                  </span>
                  <span className="sm:text-right">
                    <StatusBadge {...describe(item)} />
                    <span className="mt-1 block">{formatPrice(item.priceCents)}</span>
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
          <ul className="mt-3 space-y-2">
            {vouchers.map((voucher) => (
              <li key={voucher.publicId}>
                <Link href={`/bons/${voucher.publicId}`} className={`flex flex-wrap items-start justify-between gap-2 rounded border-l-8 px-3 py-3 ${LINE_STYLES[getVoucherTone(voucher)]}`}>
                  <span>
                    <strong className="block">{voucher.activity?.title ?? `Réduction de ${formatPrice(voucher.valueCents)}`}</strong>
                    {voucher.code ?? "Paiement en cours"}
                  </span>
                  <StatusBadge tone={getVoucherTone(voucher)} label={describeVoucherState(voucher)} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
