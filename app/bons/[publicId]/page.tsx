import type { Metadata } from "next";
import type { RowDataPacket } from "mysql2/promise";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { AutoRefresh } from "@/components/auto-refresh";
import { VoucherSheet } from "@/components/voucher-sheet";
import type { Customer } from "@/lib/auth/sessions";
import { isPublicId } from "@/lib/booking/reservations";
import { getPool } from "@/lib/db/pool";
import { logger } from "@/lib/logger";
import { sendMail } from "@/lib/mail/mailer";
import { voucherLoginPath } from "@/lib/next-path";
import { mollie } from "@/lib/payments/mollie";
import { syncPayment } from "@/lib/payments/payments";
import { getCurrentCustomer } from "@/lib/session-cookie";
import { describeVoucherState } from "@/lib/vouchers/labels";
import { getVoucher } from "@/lib/vouchers/lookup";
import type { Voucher } from "@/lib/vouchers/lookup";

export const instant = false;
export const metadata: Metadata = { title: "Votre bon", robots: { index: false } };

/**
 * Voucher of a customer. Mollie also sends them back here after the payment.
 *
 * Args :
 * params (Promise): public identifier of the voucher.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function VoucherPage({ params }: PageProps<"/bons/[publicId]">) {
  await connection();
  const { publicId } = await params;
  if (!isPublicId(publicId)) notFound();
  const customer: Customer | null = await getCurrentCustomer();
  if (!customer) redirect(voucherLoginPath(publicId));
  let voucher: Voucher | null = await getVoucher(getPool(), publicId);
  let checkoutUrl: string | null = null;

  if (voucher?.userId === customer.id && voucher.status === "awaiting_payment") {
    const [payments] = await getPool().query<RowDataPacket[]>(
      "SELECT mollie_id, checkout_url FROM payments WHERE voucher_id = ? ORDER BY id DESC LIMIT 1", [voucher.id],
    );
    checkoutUrl = payments[0]?.checkout_url ?? null;
    try {
      // The customer often comes back before the webhook arrives
      if (payments[0]) await syncPayment(getPool(), mollie, payments[0].mollie_id, sendMail);
    } catch (error) {
      logger.error("Payment status could not be read", { error, publicId });
    }
    voucher = await getVoucher(getPool(), publicId);
  }

  if (!voucher || voucher.userId !== customer.id) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-24 text-center">
        <h1 className="text-4xl font-semibold text-bark-dark">Bon introuvable</h1>
        <p className="mt-4">Vous êtes peut-être connecté avec une autre adresse que celle de l&apos;achat.</p>
        <Link href="/mes-reservations" className="pressable mt-8 inline-block rounded-md bg-bark px-6 py-3 text-white hover:bg-bark-dark">
          Mes réservations et bons
        </Link>
      </div>
    );
  }
  if (voucher.status === "draft") redirect("/bons/offrir");

  const isPending: boolean = voucher.status === "awaiting_payment";
  return (
    <div className="mx-auto max-w-2xl px-4 pt-10">
      <h1 className="text-4xl font-semibold text-bark-dark print:hidden">
        {voucher.status === "active" ? "Votre bon" : isPending ? "Paiement en cours" : "Paiement non abouti"}
      </h1>
      <section className="mt-6 space-y-6 rounded-lg bg-white p-6 shadow-xl sm:p-8 print:shadow-none">
        {isPending && (
          <div className="rounded-md bg-meadow-light p-4">
            <AutoRefresh />
            <p>Nous attendons la réponse de Mollie. Cette page se met à jour toute seule.</p>
            {checkoutUrl && <a href={checkoutUrl} className="mt-3 inline-block font-bold underline">Reprendre le paiement</a>}
          </div>
        )}
        {voucher.status === "released" && (
          <>
            <p role="alert" className="rounded-md border border-red-800 bg-red-50 p-4 text-red-900">
              Le paiement a été annulé, refusé ou a expiré. Aucun bon n&apos;a été créé.
            </p>
            <Link href="/bons/offrir" className="pressable inline-block rounded-md bg-bark px-6 py-3 text-white hover:bg-bark-dark">Recommencer</Link>
          </>
        )}
        {voucher.status === "active" && (
          <>
            <p className="rounded-md bg-meadow-light p-4 print:hidden">
              <strong>{describeVoucherState(voucher)}.</strong>
              {voucher.contact?.email && <> Le code a été envoyé à <span className="break-all">{voucher.contact.email}</span>.</>}
            </p>
            <VoucherSheet voucher={voucher} pdfPath={`/bons/${publicId}/pdf`} />
          </>
        )}
      </section>
    </div>
  );
}
