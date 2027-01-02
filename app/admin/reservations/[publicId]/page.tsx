import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import Link from "next/link";
import {
  cancelByAdmin, changeReservationActivity, confirmOnSitePayment, correctReservationGroup, dropInvoice, moveReservation, postponeReservation,
  refundReservation, resendInvoice,
} from "@/app/admin/actions";
import { markArrived, undoArrival } from "@/app/admin/ticket-actions";
import { AdminForm } from "@/components/admin/admin-form";
import { AdminPage, Card } from "@/components/admin/admin-page";
import { Checkbox, Field, INPUT_STYLE } from "@/components/admin/fields";
import { SchoolCard } from "@/components/admin/school-card";
import { ReservationSummary } from "@/components/reservation-summary";
import { describePayment, describeState } from "@/lib/admin/labels";
import { getPayment, listEquivalentFormulas } from "@/lib/admin/reservations";
import type { EquivalentFormula, Payment } from "@/lib/admin/reservations";
import { requireAdmin } from "@/lib/admin-session";
import { findBan } from "@/lib/bans";
import type { Ban } from "@/lib/bans";
import { getReservation } from "@/lib/booking/reservations";
import type { Reservation } from "@/lib/booking/reservations";
import { addDays, farmToday } from "@/lib/booking/time";
import { listAgeBands } from "@/lib/content/activities";
import { getPool } from "@/lib/db/pool";
import { formatDate, formatDuration, formatInstant, formatPrice, formatTimeInput } from "@/lib/format";
import { getExtraLines, getInvoice } from "@/lib/invoices/invoices";
import type { Invoice, InvoiceLine } from "@/lib/invoices/invoices";
import { listDocuments } from "@/lib/school/documents";
import type { SchoolDocument } from "@/lib/school/documents";
import { getSupport } from "@/lib/school/support";
import type { Support } from "@/lib/school/support";
import { hasTicket } from "@/lib/tickets/code";

export const instant = false;
export const metadata: Metadata = { title: "Réservation", robots: { index: false } };

/**
 * One reservation with the actions of the farm.
 *
 * Args :
 * params (Promise): public identifier of the reservation.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function AdminReservationPage({ params }: PageProps<"/admin/reservations/[publicId]">) {
  await connection();
  await requireAdmin();
  const { publicId } = await params;
  const reservation: Reservation | null = await getReservation(getPool(), publicId);
  if (!reservation) notFound();
  const payment: Payment | null = await getPayment(getPool(), reservation.id);
  const { contact, status } = reservation;
  const isActive: boolean = status === "confirmed" || status === "to_reschedule";
  const invoice: Invoice | null = reservation.group ? await getInvoice(getPool(), reservation.id) : null;
  const today: string = farmToday(new Date());
  const isInvoiceOpen: boolean = invoice?.status === "issued" && payment?.status === "open";
  const extraLines: InvoiceLine[] = await getExtraLines(getPool(), reservation.id);
  const support: Support | null = reservation.support && await getSupport(getPool(), reservation.id);
  const documents: SchoolDocument[] = support ? await listDocuments(getPool(), reservation.id) : [];
  const isSupportPending: boolean = support?.status === "requested";
  const state = describeState({ status, date: reservation.date, payment, invoiceDueOn: invoice?.dueOn ?? null, isSupportPending }, today);
  const { voucher } = reservation;
  const ban: Ban | null = contact ? await findBan(getPool(), contact) : null;
  const formulas: EquivalentFormula[] = isActive ? await listEquivalentFormulas(getPool(), reservation) : [];
  const refundableCents: number = payment?.status === "paid" ? payment.amountCents - payment.refundedCents : 0;

  return (
    <AdminPage title={contact?.name || "Réservation"}>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card title={state.label} tone={state.tone}>
          {status === "to_reschedule" && reservation.group && (
            <p className="mb-4 rounded-md bg-meadow-light p-3">Ce groupe ne peut pas choisir une date en ligne : fixez-la avec lui, puis enregistrez-la ici.</p>
          )}
          {status === "to_reschedule" && !reservation.group && reservation.rescheduleUntil && (
            <p className="mb-4 rounded-md bg-meadow-light p-3">Nouvelle date possible jusqu&apos;au {formatDate(reservation.rescheduleUntil)}.</p>
          )}
          <ReservationSummary reservation={reservation} ageBands={await listAgeBands(getPool())} />
          <dl className="mt-2 space-y-2 border-t border-bark/20 pt-4">
            <div><dt className="inline font-bold">Paiement : </dt><dd className="inline">{describePayment(payment, voucher !== null, reservation.audience)}</dd></div>
            {voucher && (
              <div>
                <dt className="inline font-bold">Bon : </dt>
                <dd className="inline"><Link href={`/admin/bons/${voucher.publicId}`} className="underline">{voucher.code}</Link>{voucher.isReturned && ", rendu au client"}</dd>
              </div>
            )}
            {contact?.email && <div><dt className="inline font-bold">Courriel : </dt><dd className="inline break-all"><a className="underline" href={`mailto:${contact.email}`}>{contact.email}</a></dd></div>}
            {contact?.phone && <div><dt className="inline font-bold">Téléphone : </dt><dd className="inline"><a className="underline" href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}>{contact.phone}</a></dd></div>}
            {contact?.comment && <div><dt className="font-bold">Message</dt><dd className="whitespace-pre-line break-words">{contact.comment}</dd></div>}
          </dl>
          {ban && (
            <p className="mt-4 rounded-md border border-red-800 bg-red-50 p-3 text-red-900">
              Cette personne correspond à un <Link href="/admin/bannissements" className="underline">bannissement</Link>.
            </p>
          )}
          {contact && !ban && (
            <p className="mt-4 text-sm">
              <Link href={`/admin/bannissements?reservation=${publicId}`} className="underline">Bannir cette personne</Link>
            </p>
          )}
        </Card>
        <div className="space-y-6">
          {support && (
            <SchoolCard
              publicId={publicId}
              support={support}
              documents={documents}
              isConfirmed={status === "confirmed"}
              isOver={today >= reservation.date}
              canDecide={payment?.status === "open"}
            />
          )}
          {hasTicket(reservation) && (
            <Card title="Billet et arrivée">
              <div className="space-y-4">
                <p>
                  {reservation.arrivedAt ? `Arrivée enregistrée le ${formatInstant(reservation.arrivedAt)}.` : "Le billet n'a pas encore été utilisé."}{" "}
                  <a href={`/admin/reservations/${publicId}/billet`} target="_blank" className="underline">Ouvrir le billet (PDF)</a>
                </p>
                {reservation.arrivedAt
                  ? <AdminForm key="undo" action={undoArrival.bind(null, publicId)} submitLabel="Annuler l'arrivée" isDiscreet />
                  : <AdminForm key="mark" action={markArrived.bind(null, publicId)} submitLabel="Marquer comme arrivé" isDiscreet />}
              </div>
            </Card>
          )}
          {invoice && (
            <Card title={`Facture ${invoice.number}`} tone={invoice.status === "issued" ? undefined : "muted"}>
              <p>
                {formatPrice(invoice.amountCents)}, {invoice.status === "cancelled"
                  ? "annulée"
                  : payment?.status === "paid" ? "payée" : `payable jusqu'au ${formatDate(invoice.dueOn)}`}.{" "}
                <a href={`/admin/reservations/${publicId}/facture`} target="_blank" className="underline">Ouvrir le PDF</a>
              </p>
              {isInvoiceOpen && payment && (
                <div className="mt-4 flex flex-wrap items-start gap-4">
                  <AdminForm action={confirmOnSitePayment.bind(null, payment.id)} submitLabel="Marquer comme payée" />
                  <AdminForm action={resendInvoice.bind(null, publicId)} submitLabel="Renvoyer par courriel" isDiscreet />
                  {status === "cancelled" && (
                    <AdminForm action={dropInvoice.bind(null, publicId)} submitLabel="Annuler la facture" confirmation="Renoncer à cette facture ?" isDiscreet />
                  )}
                </div>
              )}
            </Card>
          )}
          {isInvoiceOpen && isActive && (
            <Card title="Corriger l'effectif et la facture">
              <AdminForm
                action={correctReservationGroup.bind(null, publicId)}
                submitLabel="Corriger et envoyer la facture"
                keepsValues
              >
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Enfants" name="children" type="number" min={1} max={999} defaultValue={reservation.party.children} required />
                  <Field label="Accompagnants" name="adults" type="number" min={0} max={999} defaultValue={reservation.party.adults} required />
                  <Field label="Prix sans les lignes (vide : automatique)" name="price" inputMode="decimal" />
                </div>
                <fieldset className="space-y-2">
                  <legend className="font-bold">Lignes supplémentaires</legend>
                  <p className="text-sm">Par exemple une collation, ou un montant négatif pour un rabais. Le soutien de L&apos;école à la ferme se règle dans sa propre carte, pas ici. Videz une ligne pour la retirer.</p>
                  {Array.from({ length: Math.min(10, extraLines.length + 3) }, (_, index) => (
                    <div key={index} className="grid grid-cols-[1fr_7rem] gap-2">
                      <input name="lineLabel" aria-label={`Libellé de la ligne ${index + 1}`} maxLength={120} defaultValue={extraLines[index]?.label} className={INPUT_STYLE} />
                      <input
                        name="lineAmount"
                        aria-label={`Montant de la ligne ${index + 1} en CHF`}
                        placeholder="CHF"
                        defaultValue={extraLines[index] ? (extraLines[index].amountCents / 100).toFixed(2) : undefined}
                        className={INPUT_STYLE}
                      />
                    </div>
                  ))}
                </fieldset>
                <p className="text-sm">Si le nombre d&apos;enfants ne change pas, le prix convenu reste le même. Le client reçoit la nouvelle facture par courriel.</p>
              </AdminForm>
            </Card>
          )}
          {payment?.status === "open" && !payment.providerId && !invoice && !isSupportPending && isActive && (
            <Card title="Paiement sur place">
              <AdminForm action={confirmOnSitePayment.bind(null, payment.id)} submitLabel="Marquer comme payé" />
            </Card>
          )}
          {isActive && (
            <Card title={status === "to_reschedule" ? "Replacer" : "Déplacer"}>
              <AdminForm action={moveReservation.bind(null, publicId)} submitLabel="Enregistrer la nouvelle date">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Date" name="date" type="date" min={farmToday(new Date())} required />
                  {!reservation.isSession && <Field label="Heure de début" name="start" type="time" required />}
                </div>
                {reservation.isSession
                  ? <Checkbox name="allowOverflow">Accepter le dépassement des places</Checkbox>
                  : <Checkbox name="allowClose">Accepter moins que la marge habituelle</Checkbox>}
                <p className="text-sm">{reservation.isSession ? "Choisissez un samedi de la liste « Samedis matin »." : "Les horaires d'ouverture ne sont pas vérifiés."} Le client reçoit la nouvelle date par courriel.</p>
              </AdminForm>
            </Card>
          )}
          {isActive && voucher?.kind === "activity" && (
            <Card title="Changer d'activité">
              {formulas.length === 0 ? (
                <p className="text-sm">Aucune autre activité n&apos;a la même valeur pour ce groupe.</p>
              ) : (
                <AdminForm
                  action={changeReservationActivity.bind(null, publicId)}
                  submitLabel="Changer l'activité"
                >
                  <label className="block text-sm font-bold">
                    Activité de même valeur
                    <select name="formula" className={`${INPUT_STYLE} font-normal`}>
                      {formulas.map((formula) => (
                        <option key={`${formula.activityId}-${formula.durationMinutes}`} value={`${formula.activityId}-${formula.durationMinutes}`}>
                          {formula.title}, {formatDuration(formula.durationMinutes)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Date" name="date" type="date" min={farmToday(new Date())} defaultValue={reservation.date} required />
                    <Field label="Heure de début" name="start" type="time" defaultValue={formatTimeInput(reservation.startMinute)} required />
                  </div>
                  <Checkbox name="allowClose">Accepter moins que la marge habituelle</Checkbox>
                  <Checkbox name="allowOverflow">Samedi matin : accepter le dépassement des places</Checkbox>
                  <p className="text-sm">Les horaires d&apos;ouverture et les âges acceptés ne sont pas vérifiés. Le client est prévenu par courriel.</p>
                </AdminForm>
              )}
            </Card>
          )}
          {refundableCents > 0 && (
            <Card title="Rembourser">
              <AdminForm
                // The suggested amount follows each refund
                key={refundableCents}
                action={refundReservation.bind(null, publicId)}
                submitLabel="Rembourser"
                confirmation="Confirmer ce remboursement ? Il ne peut pas être annulé ici."
              >
                <Field label="Montant en CHF" name="amount" inputMode="decimal" defaultValue={(refundableCents / 100).toFixed(2)} required />
                {isActive && <Checkbox name="cancel" isChecked>Annuler aussi la réservation et libérer le créneau</Checkbox>}
                {isActive && voucher && <Checkbox name="returnsVoucher" isChecked>Si la réservation est annulée, rendre le bon utilisable</Checkbox>}
                {!payment?.providerId && <p className="text-sm">Payé sur place : rendez l&apos;argent vous-même, le site ne fait que l&apos;enregistrer.</p>}
              </AdminForm>
            </Card>
          )}
          {isActive && (
            <Card title="Annuler">
              <div className="space-y-6">
                {status === "confirmed" && (
                  <div className="space-y-2">
                    <p className="text-sm">
                      {reservation.group
                        ? "La ferme ne peut pas assurer l'activité : le créneau est libéré et vous fixez une autre date avec le groupe. La facture attend."
                        : "La ferme ne peut pas assurer l'activité : le client garde son paiement et a 12 mois pour choisir une autre date en ligne."}
                    </p>
                    <AdminForm action={postponeReservation.bind(null, publicId)} submitLabel="Annuler et proposer une autre date" confirmation="Annuler cette date et prévenir le client ?" isDiscreet />
                  </div>
                )}
                <div className="space-y-2">
                  <p className="text-sm">{isInvoiceOpen || isSupportPending ? "Annulation définitive. Elle est gratuite jusqu'à 7 jours avant la visite." : "Annulation définitive, sans remboursement."}</p>
                  <AdminForm action={cancelByAdmin.bind(null, publicId)} submitLabel="Annuler définitivement" confirmation="Annuler définitivement, sans remboursement ?" isDiscreet>
                    {isInvoiceOpen && <Checkbox name="keepsInvoice">La facture reste due{today > addDays(reservation.date, -7) ? " (moins de 7 jours avant la visite)" : ""}</Checkbox>}
                    {voucher && <Checkbox name="returnsVoucher" isChecked>Rendre le bon utilisable</Checkbox>}
                  </AdminForm>
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>
    </AdminPage>
  );
}
