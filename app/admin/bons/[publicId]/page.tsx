import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { refundVoucherByAdmin, resendVoucher, saveVoucher, toggleVoucher } from "@/app/admin/bons/actions";
import { AdminForm } from "@/components/admin/admin-form";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { Field, TextArea } from "@/components/admin/fields";
import { VoucherSheet } from "@/components/voucher-sheet";
import { describePayment } from "@/lib/admin/labels";
import type { Payment } from "@/lib/admin/reservations";
import { getVoucherPayment } from "@/lib/admin/vouchers";
import { requireAdmin } from "@/lib/admin-session";
import { isPublicId } from "@/lib/booking/reservations";
import { getPool } from "@/lib/db/pool";
import { formatPrice } from "@/lib/format";
import { describeVoucherState, getVoucherTone } from "@/lib/vouchers/labels";
import { getVoucher, getVoucherState } from "@/lib/vouchers/lookup";
import type { Voucher, VoucherState } from "@/lib/vouchers/lookup";
import { MAX_MESSAGE_LENGTH } from "@/lib/vouchers/purchase";

export const instant = false;
export const metadata: Metadata = { title: "Bon", robots: { index: false } };

/**
 * One voucher with the actions of the farm.
 *
 * Args :
 * params (Promise): public identifier of the voucher.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminVoucherPage({ params }: PageProps<"/admin/bons/[publicId]">) {
  await connection();
  await requireAdmin();
  const { publicId } = await params;
  const voucher: Voucher | null = isPublicId(publicId) ? await getVoucher(getPool(), publicId) : null;
  if (voucher?.status !== "active") notFound();
  const payment: Payment | null = await getVoucherPayment(getPool(), voucher.id);
  const state: VoucherState = getVoucherState(voucher);
  const isUnused: boolean = state !== "used" && state !== "in_use";
  const refundableCents: number = payment?.status === "paid" ? payment.amountCents - payment.refundedCents : 0;
  const { contact } = voucher;

  return (
    <AdminPage title="Bon">
      <div className="grid items-start gap-6 lg:grid-cols-2 print:block">
        <div className="space-y-6">
          <Card><VoucherSheet voucher={voucher} pdfPath={`/admin/bons/${publicId}/pdf`} /></Card>
          <div className="print:hidden">
            <Card title={describeVoucherState(voucher)} tone={getVoucherTone(voucher)}>
              <dl className="space-y-2">
                {voucher.usedBy && (
                  <div><dt className="inline font-bold">Réservation : </dt><dd className="inline"><Link href={`/admin/reservations/${voucher.usedBy.publicId}`} className="underline">ouvrir</Link></dd></div>
                )}
                <div><dt className="inline font-bold">Valeur : </dt><dd className="inline">{formatPrice(voucher.valueCents)}</dd></div>
                <div><dt className="inline font-bold">Paiement : </dt><dd className="inline">{voucher.origin === "gift" ? "Offert" : describePayment(payment)}</dd></div>
                {contact?.name && <div><dt className="inline font-bold">Client : </dt><dd className="inline break-words">{contact.name}</dd></div>}
                {contact?.email && <div><dt className="inline font-bold">Courriel : </dt><dd className="inline break-all"><a className="underline" href={`mailto:${contact.email}`}>{contact.email}</a></dd></div>}
                {contact?.phone && <div><dt className="inline font-bold">Téléphone : </dt><dd className="inline"><a className="underline" href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}>{contact.phone}</a></dd></div>}
              </dl>
            </Card>
          </div>
        </div>
        <div className="space-y-6 print:hidden">
          <Card title="Modifier">
            <AdminForm action={saveVoucher.bind(null, publicId)} submitLabel="Enregistrer" keepsValues>
              <Field label="Valable jusqu'au" name="expiresOn" type="date" defaultValue={voucher.expiresOn ?? ""} required />
              <TextArea label="Message pour le bénéficiaire" name="recipientMessage" rows={3} maxLength={MAX_MESSAGE_LENGTH} defaultValue={voucher.recipientMessage} />
              <TextArea label="Remarque pour la ferme, jamais visible par le client" name="farmNote" rows={3} maxLength={1000} defaultValue={voucher.farmNote} />
            </AdminForm>
          </Card>
          {contact?.email && state === "valid" && (
            <Card title="Envoyer">
              <AdminForm action={resendVoucher.bind(null, publicId)} submitLabel="Renvoyer le code par courriel" isDiscreet />
            </Card>
          )}
          {isUnused && (!voucher.isDisabled || !payment?.refundedCents) && (
            <Card title={voucher.isDisabled ? "Réactiver" : "Désactiver"}>
              <AdminForm
                action={toggleVoucher.bind(null, publicId, !voucher.isDisabled)}
                submitLabel={voucher.isDisabled ? "Réactiver le bon" : "Désactiver le bon"}
                isDiscreet
              >
                <p className="text-sm">{voucher.isDisabled ? "Le client pourra de nouveau utiliser le code." : "Le code ne fonctionne plus, sans remboursement. Vous pourrez le réactiver."}</p>
              </AdminForm>
            </Card>
          )}
          {isUnused && refundableCents > 0 && (
            <Card title="Rembourser">
              <AdminForm
                action={refundVoucherByAdmin.bind(null, publicId)}
                submitLabel={`Rembourser ${formatPrice(refundableCents)}`}
                confirmation="Rembourser ce bon ? Il ne pourra plus jamais être utilisé."
                isDiscreet
              >
                <p className="text-sm">
                  Les conditions excluent le remboursement : à réserver aux cas exceptionnels, comme un achat en double.
                  Aucun courriel n&apos;est envoyé : prévenez le client vous-même.
                  {!payment?.providerId && " Payé sur place : rendez l'argent vous-même, le site ne fait que l'enregistrer."}
                </p>
              </AdminForm>
            </Card>
          )}
        </div>
      </div>
    </AdminPage>
  );
}
