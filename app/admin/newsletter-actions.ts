"use server";

import { redirect } from "next/navigation";
import { AdminError, readLimitedText } from "@/lib/admin/forms";
import type { ActionResult } from "@/lib/admin/forms";
import { preparePhoto } from "@/lib/admin/images";
import { runAction } from "@/lib/admin/run-action";
import { getPool } from "@/lib/db/pool";
import { formatCount } from "@/lib/format";
import { sendMail } from "@/lib/mail/mailer";
import { buildNewsletterMail } from "@/lib/mail/newsletter";
import {
  createNewsletter, deleteNewsletter, getNewsletter, queueNewsletter, saveNewsletterPhoto, stopNewsletter, updateNewsletter,
  validateButton,
} from "@/lib/newsletter/newsletters";
import type { Newsletter, NewsletterContent } from "@/lib/newsletter/newsletters";

/**
 * Read the texts of a newsletter.
 *
 * Args :
 * form (FormData): submitted form.
 *
 * Return :
 * The checked texts (NewsletterContent)
 */
function readContent(form: FormData): NewsletterContent {
  return {
    subject: readLimitedText(form, "subject", "Objet", 150),
    body: readLimitedText(form, "body", "Texte", 10_000),
    ...validateButton(
      readLimitedText(form, "buttonLabel", "Texte du bouton", 60, false),
      readLimitedText(form, "buttonUrl", "Lien du bouton", 500, false),
    ),
  };
}

/**
 * Create a draft, then open it.
 *
 * Args :
 * form (FormData): texts of the newsletter.
 *
 * Return :
 * The reason of a refusal (Promise<ActionResult>)
 */
export async function addNewsletter(form: FormData): Promise<ActionResult> {
  let id: number = 0;
  const result: ActionResult = await runAction(async () => {
    id = await createNewsletter(getPool(), readContent(form));
    return "Brouillon créé.";
  });
  if (result.isOk) redirect(`/admin/newsletter/${id}`);
  return result;
}

/**
 * Save the texts of a draft.
 *
 * Args :
 * id (number): draft to change.
 * form (FormData): texts of the newsletter.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveNewsletter(id: number, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await updateNewsletter(getPool(), Number(id), readContent(form));
    return "Brouillon enregistré.";
  });
}

/**
 * Replace the photo of a draft.
 *
 * Args :
 * id (number): draft to change.
 * form (FormData): uploaded file.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function uploadNewsletterPhoto(id: number, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const file: FormDataEntryValue | null = form.get("photo");
    if (!(file instanceof File) || file.size === 0) throw new AdminError("Choisissez une photo.");
    await saveNewsletterPhoto(getPool(), Number(id), await preparePhoto(new Uint8Array(await file.arrayBuffer()), "jpeg"));
    return "Photo enregistrée.";
  });
}

/**
 * Remove the photo of a draft.
 *
 * Args :
 * id (number): draft to change.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function removeNewsletterPhoto(id: number): Promise<ActionResult> {
  return runAction(async () => {
    await saveNewsletterPhoto(getPool(), Number(id), null);
    return "Photo retirée.";
  });
}

/**
 * Delete a draft, then open the list.
 *
 * Args :
 * id (number): draft to delete.
 *
 * Return :
 * The reason of a refusal (Promise<ActionResult>)
 */
export async function removeNewsletter(id: number): Promise<ActionResult> {
  const result: ActionResult = await runAction(async () => {
    await deleteNewsletter(getPool(), Number(id));
    return "Brouillon supprimé.";
  });
  if (result.isOk) redirect("/admin/newsletter");
  return result;
}

/**
 * Send a newsletter to the farm only.
 *
 * Args :
 * id (number): newsletter to try.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function testNewsletter(id: number): Promise<ActionResult> {
  return runAction(async () => {
    const farmAddress: string | undefined = process.env.MAIL_NOTIFY;
    if (!farmAddress) throw new AdminError("Aucune adresse de la ferme n'est configurée sur le serveur (MAIL_NOTIFY).");
    const newsletter: Newsletter | null = await getNewsletter(getPool(), Number(id));
    if (!newsletter) throw new AdminError("Cette newsletter n'existe plus.");
    const mail = buildNewsletterMail(newsletter, farmAddress, null);
    await sendMail({ ...mail, subject: `[ESSAI] ${mail.subject}` });
    return `Essai envoyé à ${farmAddress}.`;
  });
}

/**
 * Queue a newsletter for every subscriber.
 *
 * Args :
 * id (number): draft to send.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function startNewsletter(id: number): Promise<ActionResult> {
  return runAction(async () => {
    const count: number = await queueNewsletter(getPool(), Number(id));
    return `Envoi programmé pour ${formatCount(count, "abonné")}. Il commence dans les 15 minutes environ.`;
  });
}

/**
 * Stop the emails that have not left yet.
 *
 * Args :
 * id (number): newsletter to stop.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function haltNewsletter(id: number): Promise<ActionResult> {
  return runAction(async () => {
    const count: number = await stopNewsletter(getPool(), Number(id));
    return `Envoi arrêté. Mails non envoyés : ${count}.`;
  });
}
