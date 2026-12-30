import type { Metadata } from "next";
import { connection } from "next/server";
import { payVoucher, resendBuyerCode, restartVoucher, submitBuyer, submitBuyerCode } from "@/app/bons/actions";
import { signOut } from "@/app/reservation/verification-actions";
import { VerificationSteps } from "@/components/verification-steps";
import { VoucherForm } from "@/components/voucher-form";
import { isInvoiced } from "@/lib/booking/groups";
import type { Customer } from "@/lib/auth/sessions";
import { getActivity, listActivities, listCountedBands } from "@/lib/content/activities";
import type { Activity } from "@/lib/content/activities";
import { getPool } from "@/lib/db/pool";
import { FARM } from "@/lib/farm";
import { formatDuration, formatPrice } from "@/lib/format";
import { readHolderToken } from "@/lib/holder-cookie";
import { describeParty } from "@/lib/mail/reservation";
import { isPaymentConfigured } from "@/lib/payments/mollie";
import { getCurrentCustomer } from "@/lib/session-cookie";
import type { Voucher } from "@/lib/vouchers/lookup";
import { getActiveDraft, MAX_MESSAGE_LENGTH, VALIDITY_YEARS } from "@/lib/vouchers/purchase";

export const instant = false;
export const metadata: Metadata = { title: "Offrir un bon", description: "Offrez une activité à la Ferme Les Biolles." };

/**
 * Purchase of a voucher: its content, then the details of the buyer and the payment.
 *
 * Return :
 * The page (Promise<JSX.Element>)
 */
export default async function BuyVoucherPage() {
  await connection();
  const token: string | null = await readHolderToken();
  const draft: Voucher | null = token ? await getActiveDraft(getPool(), token) : null;

  if (!draft?.activity || !draft.party || draft.durationMinutes === null) {
    const activities: (Activity | null)[] = await Promise.all(
      (await listActivities(getPool())).filter(({ audience }) => !isInvoiced(audience)).map(({ slug }) => getActivity(getPool(), slug)),
    );
    return (
      <div className="mx-auto max-w-2xl px-4 pt-10">
        <h1 className="text-4xl font-semibold text-bark-dark">Offrir un bon</h1>
        <div className="my-6 space-y-2">
          <p>Un bon donne droit à une activité. Pour en offrir plusieurs, achetez un bon par activité.</p>
          <p>
            Le bon arrive par courriel, prêt à imprimer. Pour le payer en espèces à la ferme, contactez-nous au{" "}
            <a className="font-bold underline" href={FARM.phoneLink}>{FARM.phone}</a>.
          </p>
        </div>
        <VoucherForm
          activities={activities.flatMap((activity) =>
            activity ? [{ slug: activity.slug, title: activity.title, rates: activity.rates, excludedAges: activity.excludedAges, adultRule: activity.adultRule, groupNote: activity.groupNote }] : [])}
          ageBands={await listCountedBands(getPool())}
          maxMessageLength={MAX_MESSAGE_LENGTH}
        />
      </div>
    );
  }

  const customer: Customer | null = await getCurrentCustomer();
  const rows: [string, string][] = [
    ["Activité", draft.activity.title], ["Groupe", describeParty(draft.party)], ["Durée", formatDuration(draft.durationMinutes)],
  ];
  if (draft.recipientMessage) rows.push(["Message", draft.recipientMessage]);
  rows.push(["Total", formatPrice(draft.valueCents)]);

  return (
    <div className="mx-auto max-w-2xl px-4 pt-10">
      <h1 className="text-4xl font-semibold text-bark-dark">Offrir un bon</h1>
      <section className="mt-6 rounded-lg bg-white p-6 shadow-xl sm:p-8">
        <dl className="divide-y divide-bark/20">
          {rows.map(([label, value]) => (
            <div key={label} className="grid gap-1 py-3 sm:grid-cols-[8rem_1fr]">
              <dt className="font-bold">{label}</dt>
              <dd className="whitespace-pre-line break-words">{value}</dd>
            </div>
          ))}
        </dl>
        <form action={restartVoucher} className="mt-6">
          <button type="submit" className="pressable rounded-md border border-bark px-6 py-2.5 text-bark hover:bg-bark hover:text-white">Recommencer</button>
        </form>
      </section>
      <section className="mt-8 rounded-lg bg-white p-6 shadow-xl sm:p-8">
        {customer && !draft.contact && (
          <form action={signOut} className="mb-6 flex flex-wrap justify-between gap-2 border-b border-bark/20 pb-4 text-sm">
            <span className="break-all">Connecté avec {customer.email}</span>
            <button type="submit" className="text-bark underline">Se déconnecter</button>
          </form>
        )}
        <VerificationSteps
          // A new draft or account starts again with fresh values
          key={`${draft.publicId}-${customer?.id ?? 0}`}
          initial={draft.contact
            ? { ...draft.contact, comment: draft.farmNote }
            : { name: customer?.name ?? "", email: customer?.email ?? "", phone: customer?.phone ?? "", comment: "" }}
          savedEmail={draft.contact?.email ?? null}
          isVerified={draft.userId !== null}
          priceCents={draft.valueCents}
          isPaymentAvailable={isPaymentConfigured()}
          texts={{
            commentHelp: "Seule la ferme lit ce message. Il n'apparaît pas sur le bon.",
            rules: [
              "Le code est envoyé à votre adresse, pas au bénéficiaire.",
              `Le bon est valable ${VALIDITY_YEARS} ans et s'utilise en une seule fois.`,
              "Les bons ne sont pas remboursés. L'activité peut être changée pour une autre de même valeur, en prévenant la ferme avant.",
            ],
            paymentHelp: "Vous allez payer sur la page sécurisée de Mollie.",
          }}
          actions={{ submitContact: submitBuyer, submitCode: submitBuyerCode, resendCode: resendBuyerCode, pay: payVoucher }}
        />
      </section>
    </div>
  );
}
