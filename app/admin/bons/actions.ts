"use server";

import { redirect } from "next/navigation";
import { AdminError, readAmount, readCount, readLimitedText, readText } from "@/lib/admin/forms";
import type { ActionResult } from "@/lib/admin/forms";
import { runAction } from "@/lib/admin/run-action";
import { createVoucher, refundVoucher, setVoucherDisabled, updateVoucher } from "@/lib/admin/vouchers";
import { isValidEmail, isValidPhone } from "@/lib/booking/contact";
import { getPool } from "@/lib/db/pool";
import { formatPrice } from "@/lib/format";
import { logger } from "@/lib/logger";
import { sendMail } from "@/lib/mail/mailer";
import { prepareVoucherMail } from "@/lib/mail/voucher";
import { mollie } from "@/lib/payments/mollie";
import { getVoucher, getVoucherState } from "@/lib/vouchers/lookup";
import type { Voucher } from "@/lib/vouchers/lookup";
import { MAX_MESSAGE_LENGTH } from "@/lib/vouchers/purchase";

const MAX_NOTE_LENGTH = 1000;

/**
 * Read the message printed on a voucher and the note kept by the farm.
 *
 * Args :
 * form (FormData): submitted form.
 *
 * Return :
 * Both texts, a long one throws an AdminError (object)
 */
function readTexts(form: FormData): { recipientMessage: string; farmNote: string } {
  return {
    recipientMessage: readLimitedText(form, "recipientMessage", "Message pour le bénéficiaire", MAX_MESSAGE_LENGTH, false),
    farmNote: readLimitedText(form, "farmNote", "Remarque pour la ferme", MAX_NOTE_LENGTH, false),
  };
}

/**
 * Create a voucher, send it when an address is given, then open it.
 *
 * Args :
 * form (FormData): details of the voucher.
 *
 * Return :
 * The reason of a refusal, a success opens the voucher (Promise<ActionResult>)
 */
export async function addVoucher(form: FormData): Promise<ActionResult> {
  let publicId: string = "";
  const result: ActionResult = await runAction(async () => {
    const isDiscount: boolean = readText(form, "kind") === "discount";
    const email: string = readText(form, "email").toLowerCase();
    const phone: string = readText(form, "phone");
    const valueCents: number | null = readText(form, "price") ? readAmount(form, "price") : null;
    if (Number.isNaN(valueCents)) throw new AdminError("Indiquez un montant valable, par exemple 80 ou 82.50.");
    if (email && !isValidEmail(email)) throw new AdminError("Indiquez une adresse courriel complète, ou laissez le champ vide.");
    if (phone && !isValidPhone(phone)) throw new AdminError("Indiquez un numéro complet, ou laissez le champ vide.");
    const name: string = readLimitedText(form, "name", "Prénom et nom", 120, email !== "");
    publicId = await createVoucher(getPool(), {
      formula: isDiscount
        ? null
        : {
            activityId: readCount(form, "activity"), durationMinutes: readCount(form, "duration"),
            party: {
              babies: readCount(form, "babies"), children: readCount(form, "children"), juniors: readCount(form, "juniors"),
              teens: readCount(form, "teens"), adults: readCount(form, "adults"),
            },
          },
      valueCents, isGift: readText(form, "origin") === "gift", name, email, phone, ...readTexts(form),
      expiresOn: readText(form, "expiresOn") || null,
    });
    const voucher: Voucher | null = await getVoucher(getPool(), publicId);
    if (voucher && email) {
      try {
        await sendMail(await prepareVoucherMail(getPool(), voucher));
      } catch (error) {
        // The voucher exists, and its page can send the email again
        logger.error("Voucher email failed", { error, publicId });
      }
    }
    return "";
  });
  if (!result.isOk) return result;
  redirect(`/admin/bons/${publicId}`);
}

/**
 * Save the end date and the texts of a voucher.
 *
 * Args :
 * publicId (string): public identifier of the voucher.
 * form (FormData): new values.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveVoucher(publicId: string, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await updateVoucher(getPool(), publicId, { expiresOn: readText(form, "expiresOn"), ...readTexts(form) });
    return "Bon enregistré.";
  });
}

/**
 * Block a voucher, or make it work again.
 *
 * Args :
 * publicId (string): public identifier of the voucher.
 * isDisabled (boolean): true to block it.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function toggleVoucher(publicId: string, isDisabled: boolean): Promise<ActionResult> {
  return runAction(async () => {
    await setVoucherDisabled(getPool(), publicId, isDisabled === true);
    return isDisabled === true ? "Bon désactivé." : "Bon réactivé.";
  });
}

/**
 * Send the code again to the address of the voucher.
 *
 * Args :
 * publicId (string): public identifier of the voucher.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function resendVoucher(publicId: string): Promise<ActionResult> {
  return runAction(async () => {
    const voucher: Voucher | null = await getVoucher(getPool(), publicId);
    if (!voucher?.contact?.email || getVoucherState(voucher) !== "valid") throw new AdminError("Ce bon ne peut pas être envoyé.");
    await sendMail(await prepareVoucherMail(getPool(), voucher));
    return `Bon envoyé à ${voucher.contact.email}.`;
  });
}

/**
 * Refund an unused voucher, which stops working.
 *
 * Args :
 * publicId (string): public identifier of the voucher.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function refundVoucherByAdmin(publicId: string): Promise<ActionResult> {
  return runAction(async () => {
    const amountCents: number = await refundVoucher(getPool(), mollie, publicId);
    return `Remboursement de ${formatPrice(amountCents)} enregistré. Le bon est désactivé.`;
  });
}
