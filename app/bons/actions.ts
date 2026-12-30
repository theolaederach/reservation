"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { BookingError } from "@/lib/booking/errors";
import { AGE_CODES } from "@/lib/booking/pricing";
import type { Party } from "@/lib/booking/pricing";
import { processCode, processContact, processResend } from "@/lib/checkout";
import type { CheckoutItem, CodeState, ContactState } from "@/lib/checkout";
import { getPool } from "@/lib/db/pool";
import { FARM } from "@/lib/farm";
import { ensureHolderToken, readHolderToken } from "@/lib/holder-cookie";
import { logger } from "@/lib/logger";
import { mollie } from "@/lib/payments/mollie";
import { startVoucherPayment } from "@/lib/payments/payments";
import { clearVoucherCode, writeVoucherCode } from "@/lib/voucher-cookie";
import { findUsableVoucher } from "@/lib/vouchers/lookup";
import type { Voucher, VoucherRefusal } from "@/lib/vouchers/lookup";
import { attachBuyer, createDraft, deleteDraft, getActiveDraft, MAX_MESSAGE_LENGTH, saveBuyer } from "@/lib/vouchers/purchase";

export type VoucherChoice = { slug: string; durationMinutes: number; party: Party; recipientMessage: string };

const EXPIRED_MESSAGE = "Le délai pour terminer est écoulé. Préparez à nouveau votre bon.";
const REFUSALS: Record<VoucherRefusal, string> = {
  unknown: "Ce code n'existe pas. Vérifiez-le et réessayez.",
  unpaid: "Ce bon n'est pas encore payé.",
  used: "Ce bon a déjà été utilisé.",
  in_use: "Une réservation est déjà en cours avec ce bon. Réessayez dans quelques minutes.",
  disabled: `Ce bon n'est plus valable. Contactez la ferme au ${FARM.phone}.`,
  expired: `Ce bon a expiré. Contactez la ferme au ${FARM.phone}.`,
  test: "Ce bon a été créé pendant les tests et n'a pas été payé.",
};

/**
 * Check a voucher and remember it, then open its activity.
 *
 * Args :
 * typedCode (string): code typed by the customer.
 *
 * Return :
 * The reason of a refusal, or an empty text for a discount (Promise<string>)
 */
export async function enterVoucher(typedCode: string): Promise<string> {
  let voucher: Voucher;
  try {
    const found = await findUsableVoucher(getPool(), String(typedCode), await readHolderToken());
    if ("refusal" in found) return REFUSALS[found.refusal];
    voucher = found.voucher;
    if (voucher.activity && !voucher.activity.isVisible) {
      return `L'activité de ce bon n'est plus proposée en ligne. Contactez la ferme au ${FARM.phone}.`;
    }
    await writeVoucherCode(voucher.code ?? "");
  } catch (error) {
    logger.error("Voucher could not be checked", { error });
    return "Le bon n'a pas pu être vérifié. Réessayez dans quelques instants.";
  }
  if (voucher.activity) redirect(`/${voucher.activity.slug}`);
  refresh();
  return "";
}

/**
 * Forget the voucher entered in this browser. The voucher itself stays valid.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function forgetVoucher(): Promise<void> {
  await clearVoucherCode();
  refresh();
}

/**
 * Check the shape of data sent by the browser, which can be anything.
 *
 * Args :
 * value (unknown): received data.
 *
 * Return :
 * True when every field has the expected type (boolean)
 */
function isVoucherChoice(value: unknown): value is VoucherChoice {
  const choice = value as Partial<VoucherChoice> | null;
  const party = choice?.party as Partial<Party> | undefined | null;
  return (
    typeof choice?.slug === "string" &&
    Number.isInteger(choice.durationMinutes) &&
    typeof choice.recipientMessage === "string" &&
    typeof party === "object" &&
    party !== null &&
    AGE_CODES.every((code) => Number.isInteger(party[code]))
  );
}

/**
 * Save what the voucher gives, then show the next step.
 *
 * Args :
 * choice (VoucherChoice): activity, duration, group and message.
 *
 * Return :
 * A message when the voucher is not possible (Promise<string>)
 */
export async function prepareVoucher(choice: VoucherChoice): Promise<string> {
  if (!isVoucherChoice(choice)) return "Votre demande est incomplète. Rechargez la page et recommencez.";
  const recipientMessage: string = choice.recipientMessage.trim();
  if (recipientMessage.length > MAX_MESSAGE_LENGTH) return `Limitez votre message à ${MAX_MESSAGE_LENGTH} caractères.`;
  try {
    await createDraft(getPool(), { ...choice, recipientMessage, holderToken: await ensureHolderToken() });
  } catch (error) {
    if (error instanceof BookingError && error.code === "adults_missing") return "Il manque des adultes pour ce groupe.";
    if (error instanceof BookingError) return "Ce bon n'est pas possible. Vérifiez le groupe et la durée.";
    logger.error("Voucher could not be prepared", { error, slug: choice.slug });
    return "Le bon n'a pas pu être préparé. Réessayez dans quelques instants.";
  }
  refresh();
  return "";
}

/**
 * Give up the voucher being prepared, to choose again.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function restartVoucher(): Promise<void> {
  const token: string | null = await readHolderToken();
  if (token) await deleteDraft(getPool(), token);
  refresh();
}

/**
 * Find the voucher that this browser is preparing.
 *
 * Return :
 * The draft, or null when there is none (Promise<CheckoutItem | null>)
 */
async function findDraft(): Promise<CheckoutItem | null> {
  const token: string | null = await readHolderToken();
  const draft: Voucher | null = token ? await getActiveDraft(getPool(), token) : null;
  if (!token || !draft) return null;
  return {
    email: draft.contact?.email ?? null,
    save: (contact, wantsNewsletter) => saveBuyer(getPool(), draft.publicId, token, contact, wantsNewsletter),
    attach: (email) => attachBuyer(getPool(), draft.publicId, token, email),
  };
}

/**
 * Save the buyer's details, then send a code unless this address is already signed in.
 *
 * Args :
 * _previous (ContactState): previous form state, unused.
 * form (FormData): submitted form.
 *
 * Return :
 * The messages and values to show again (Promise<ContactState>)
 */
export async function submitBuyer(_previous: ContactState, form: FormData): Promise<ContactState> {
  return processContact(form, findDraft, EXPIRED_MESSAGE);
}

/**
 * Check the code, then sign the buyer in and link the voucher to them.
 *
 * Args :
 * _previous (CodeState): previous form state, unused.
 * form (FormData): submitted form.
 *
 * Return :
 * The message to show (Promise<CodeState>)
 */
export async function submitBuyerCode(_previous: CodeState, form: FormData): Promise<CodeState> {
  return processCode(form, findDraft, EXPIRED_MESSAGE);
}

/**
 * Send another code to the address already typed.
 *
 * Return :
 * The message to show (Promise<CodeState>)
 */
export async function resendBuyerCode(): Promise<CodeState> {
  return processResend(findDraft, EXPIRED_MESSAGE);
}

/**
 * Open the payment page of the voucher being prepared.
 *
 * Return :
 * A message when the payment could not start (Promise<string>)
 */
export async function payVoucher(): Promise<string> {
  let destination: string;
  try {
    const token: string | null = await readHolderToken();
    const draft: Voucher | null = token ? await getActiveDraft(getPool(), token) : null;
    if (!token || !draft) return EXPIRED_MESSAGE;
    destination = await startVoucherPayment(getPool(), mollie, draft.publicId, token);
  } catch (error) {
    if (error instanceof BookingError) return EXPIRED_MESSAGE;
    logger.error("Voucher payment could not start", { error });
    return "Le paiement n'a pas pu être ouvert. Réessayez dans quelques instants.";
  }
  redirect(destination);
}
