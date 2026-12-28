"use server";

import { AdminError, readLimitedText, readText } from "@/lib/admin/forms";
import type { ActionResult } from "@/lib/admin/forms";
import { runAction } from "@/lib/admin/run-action";
import { createBan, deleteBan, MAX_BANNED_MESSAGE_LENGTH, MAX_REASON_LENGTH, saveBannedMessage } from "@/lib/bans";
import { isValidEmail, isValidPhone, normaliseContact } from "@/lib/booking/contact";
import type { ContactFields } from "@/lib/booking/contact";
import { getPool } from "@/lib/db/pool";

/**
 * Add a person to the ban list.
 *
 * Args :
 * form (FormData): name, email, phone and reason, where only one of the first three is needed.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function addBan(form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { name, email, phone }: ContactFields = normaliseContact({
      name: readLimitedText(form, "name", "Prénom et nom", 120, false),
      email: readText(form, "email"), phone: readText(form, "phone"), comment: "",
    });
    if (email && !isValidEmail(email)) throw new AdminError("Indiquez une adresse courriel complète, ou laissez le champ vide.");
    if (phone && !isValidPhone(phone)) throw new AdminError("Indiquez un numéro complet, ou laissez le champ vide.");
    await createBan(getPool(), { name, email, phone }, readLimitedText(form, "reason", "Motif", MAX_REASON_LENGTH, false));
    return "Personne bannie.";
  });
}

/**
 * Remove a person from the ban list.
 *
 * Args :
 * id (number): ban to remove.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function removeBan(id: number): Promise<ActionResult> {
  return runAction(async () => {
    await deleteBan(getPool(), Number(id));
    return "Bannissement retiré.";
  });
}

/**
 * Change the message shown to banned people.
 *
 * Args :
 * form (FormData): new message.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function changeBannedMessage(form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await saveBannedMessage(getPool(), readLimitedText(form, "message", "Message", MAX_BANNED_MESSAGE_LENGTH));
    return "Message enregistré.";
  });
}
