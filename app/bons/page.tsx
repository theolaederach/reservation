import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { forgetVoucher } from "@/app/bons/actions";
import { VoucherCodeForm } from "@/components/voucher-code-form";
import { formatDate, formatPrice } from "@/lib/format";
import { getCurrentVoucher } from "@/lib/voucher-cookie";
import type { Voucher } from "@/lib/vouchers/lookup";
import { VALIDITY_YEARS } from "@/lib/vouchers/purchase";

export const instant = false;
export const metadata: Metadata = {
  title: "Bons", description: "Offrez une activité à la Ferme Les Biolles, ou utilisez votre bon pour réserver.",
};

/**
 * Use a voucher, or start buying one.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function VouchersPage() {
  await connection();
  const voucher: Voucher | null = await getCurrentVoucher();
  const buttonStyle: string = "inline-block rounded-md bg-bark px-6 py-3 text-white hover:bg-bark-dark";
  return (
    <div className="mx-auto max-w-5xl px-4 pt-10">
      <h1 className="text-4xl font-semibold text-bark-dark">Bons</h1>
      <div className="mt-6 grid items-start gap-6 md:grid-cols-2">
        <section className="rounded-lg bg-white p-6 shadow-xl sm:p-8">
          <h2 className="text-2xl font-semibold">J&apos;ai un bon</h2>
          {voucher ? (
            <div className="mt-4 space-y-4">
              <p className="rounded-md bg-meadow-light p-4">
                Bon <strong>{voucher.code}</strong> prêt : {voucher.activity?.title ?? `${formatPrice(voucher.valueCents)} de réduction`}
                {voucher.expiresOn && `, valable jusqu'au ${formatDate(voucher.expiresOn)}`}.
              </p>
              <Link href={voucher.activity ? `/${voucher.activity.slug}` : "/#activites"} className={buttonStyle}>
                {voucher.activity ? "Choisir une date" : "Choisir une activité"}
              </Link>
              <form action={forgetVoucher}>
                <button type="submit" className="text-bark underline">Saisir un autre bon</button>
              </form>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              <p>Saisissez votre code : l&apos;activité, le groupe et la durée se remplissent tout seuls. Il ne reste plus qu&apos;à choisir une date.</p>
              <VoucherCodeForm />
            </div>
          )}
        </section>
        <section className="rounded-lg bg-white p-6 shadow-xl sm:p-8">
          <h2 className="text-2xl font-semibold">Offrir un bon</h2>
          <p className="mt-4">Choisissez une activité, un groupe et une durée. Après le paiement, vous recevez le code par courriel et pouvez imprimer le bon.</p>
          <ul className="my-4 list-disc space-y-1 pl-5 text-sm">
            <li>Valable {VALIDITY_YEARS} ans, en une seule fois.</li>
            <li>Les bons ne sont pas remboursés.</li>
            <li>L&apos;activité peut être changée pour une autre de même valeur, en prévenant la ferme avant.</li>
          </ul>
          <Link href="/bons/offrir" className={buttonStyle}>Créer un bon</Link>
        </section>
      </div>
    </div>
  );
}
