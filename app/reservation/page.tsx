import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { giveUpSlot } from "@/app/reservation/actions";
import { payReservation } from "@/app/reservation/payment-actions";
import { resendCode, signOut, submitCode, submitContact } from "@/app/reservation/verification-actions";
import { Countdown } from "@/components/countdown";
import { ReservationSummary } from "@/components/reservation-summary";
import { VerificationSteps } from "@/components/verification-steps";
import type { Customer } from "@/lib/auth/sessions";
import { getSettings } from "@/lib/booking/calendar";
import { isInvoiced } from "@/lib/booking/groups";
import { getActiveHold, getDueCents, getReservationBeingPaid } from "@/lib/booking/reservations";
import type { Reservation } from "@/lib/booking/reservations";
import { listAgeBands } from "@/lib/content/activities";
import { getPool } from "@/lib/db/pool";
import { readHolderToken } from "@/lib/holder-cookie";
import { isPaymentConfigured } from "@/lib/payments/mollie";
import { getSupportRates, quoteSupport } from "@/lib/school/rates";
import type { SupportQuote } from "@/lib/school/rates";
import { getCurrentCustomer } from "@/lib/session-cookie";

export const instant = false;
export const metadata: Metadata = { title: "Votre réservation", robots: { index: false } };

/**
 * Slot held by this browser, with the steps left before payment.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function ReservationPage() {
  // The remaining time must be computed for each visit
  await connection();
  const token: string | null = await readHolderToken();
  const now = new Date();
  const hold: Reservation | null = token ? await getActiveHold(getPool(), token, now) : null;

  if (!hold) {
    const beingPaid: Reservation | null = token ? await getReservationBeingPaid(getPool(), token) : null;
    if (beingPaid) redirect(`/reservation/${beingPaid.publicId}`);
    return (
      <div className="mx-auto max-w-2xl px-4 py-24 text-center">
        <h1 className="text-4xl font-semibold text-bark-dark">Aucun créneau réservé</h1>
        <p className="mt-4">Le délai pour terminer est peut-être écoulé. Choisissez à nouveau une activité et une heure.</p>
        <Link href="/#activites" className="mt-8 inline-block pressable rounded-md bg-bark px-6 py-3 text-white hover:bg-bark-dark">
          Voir les activités
        </Link>
      </div>
    );
  }

  const customer: Customer | null = await getCurrentCustomer();
  const { moveNoticeHours } = await getSettings(getPool());
  const hasInvoice: boolean = isInvoiced(hold.audience);
  const support: SupportQuote | null = hold.audience === "school"
    ? quoteSupport(await getSupportRates(getPool()), hold.party.children, hold.endMinute - hold.startMinute)
    : null;
  const secondsLeft: number = Math.max(1, Math.ceil(((hold.expiresAt?.getTime() ?? 0) - now.getTime()) / 1000));

  return (
    <div className="mx-auto max-w-2xl px-4 pt-10">
      <h1 className="text-4xl font-semibold text-bark-dark">Votre réservation</h1>
      <section className="mt-6 rounded-lg bg-white p-6 shadow-xl sm:p-8">
        <p className="mb-6 rounded-md bg-meadow-light p-4">
          Ce créneau est bloqué pour vous pendant encore <Countdown key={hold.publicId} seconds={secondsLeft} />.
        </p>
        <ReservationSummary reservation={hold} ageBands={await listAgeBands(getPool())} />
        <form action={giveUpSlot.bind(null, hold.slug)} className="mt-6">
          <button type="submit" className="pressable rounded-md border border-bark px-6 py-2.5 text-bark hover:bg-bark hover:text-white">
            Libérer ce créneau
          </button>
        </form>
      </section>
      <section className="mt-8 rounded-lg bg-white p-6 shadow-xl sm:p-8">
        {customer && !hold.contact && (
          <form action={signOut} className="mb-6 flex flex-wrap justify-between gap-2 border-b border-bark/20 pb-4 text-sm">
            <span className="break-all">Connecté avec {customer.email}</span>
            <button type="submit" className="text-bark underline">Se déconnecter</button>
          </form>
        )}
        <VerificationSteps
          // A new hold or account starts again with fresh values
          key={`${hold.publicId}-${customer?.id ?? 0}`}
          initial={hold.contact ?? { name: customer?.name ?? "", email: customer?.email ?? "", phone: customer?.phone ?? "", comment: "" }}
          savedEmail={hold.contact?.email ?? null}
          isVerified={hold.userId !== null}
          priceCents={getDueCents(hold)}
          isPaymentAvailable={isPaymentConfigured()}
          group={{
            audience: hold.audience, details: hold.group,
            support: support && { fullCents: hold.priceCents, classCents: support.classCents, isWanted: hold.support !== null },
          }}
          texts={{
            commentHelp: hasInvoice
              ? "Par exemple : horaires du bus, collation souhaitée, visite en allemand ou en anglais, besoins particuliers."
              : "Par exemple : visite en allemand ou en anglais, animaux préférés, besoins particuliers.",
            rules: hasInvoice ? [
              "La facture arrive par courriel. Elle est payable au plus tard 30 jours après l'activité.",
              "Si le nombre d'enfants change, prévenez la ferme : elle enverra une facture corrigée.",
              "Pour déplacer ou annuler, contactez la ferme. L'annulation est gratuite jusqu'à 7 jours avant. Ensuite, la facture peut rester due.",
            ] : [
              `Vous pourrez déplacer votre réservation une fois, jusqu'à ${moveNoticeHours} h avant.`,
              `À moins de ${moveNoticeHours} h ou en cas d'absence, le montant payé n'est pas remboursé${hold.voucher ? " et le bon est perdu" : ""}.`,
              hold.voucher ? "Les bons ne sont pas remboursés." : "Pour toute demande de remboursement, contactez la ferme.",
            ],
            paymentHelp: hasInvoice
              ? `Il n'y a rien à payer maintenant. Vous recevrez la confirmation par courriel${hold.support ? ", puis la facture quand la ferme aura répondu à votre demande de soutien" : ", avec la facture"}.`
              : "Vous allez payer sur la page sécurisée de Mollie. Votre créneau reste bloqué pendant le paiement.",
          }}
          actions={{ submitContact, submitCode, resendCode, pay: payReservation }}
        />
      </section>
    </div>
  );
}
