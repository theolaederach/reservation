"use server";

import { AdminError, readAmount, readLimitedText, readText } from "@/lib/admin/forms";
import type { ActionResult } from "@/lib/admin/forms";
import { runAction } from "@/lib/admin/run-action";
import { BookingError } from "@/lib/booking/errors";
import { getReservation } from "@/lib/booking/reservations";
import type { Reservation } from "@/lib/booking/reservations";
import { farmToday } from "@/lib/booking/time";
import { getPool } from "@/lib/db/pool";
import { refreshCalendarLater } from "@/lib/farm-calendar/refresh";
import { getInvoice } from "@/lib/invoices/invoices";
import type { Invoice } from "@/lib/invoices/invoices";
import { buildInvoicePdf } from "@/lib/invoices/pdf";
import { logger } from "@/lib/logger";
import { attachInvoice } from "@/lib/mail/invoice";
import { sendMail } from "@/lib/mail/mailer";
import { sendOnce } from "@/lib/mail/send-once";
import { addSignedDocument, prepareSignedFile, removeSignedDocument } from "@/lib/school/documents";
import type { SheetKind } from "@/lib/school/documents";
import { buildRefusalMail, sendPreparation, sendStatement } from "@/lib/school/mails";
import { decideSupport, getSupport, saveSupportSettings, saveVisitTexts } from "@/lib/school/support";
import type { Support } from "@/lib/school/support";
import type { SheetTexts, SupportRate } from "@/lib/school/rates";

const NO_ADDRESS = "Aucune adresse courriel : ouvrez les documents pour les imprimer.";

/**
 * Accept or refuse the support asked by a school, then send the invoice that waited for this answer.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 * isAccepted (boolean): answer of the farm.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function answerSupport(publicId: string, isAccepted: boolean): Promise<ActionResult> {
  return runAction(async () => {
    try {
      await decideSupport(getPool(), publicId, isAccepted === true);
    } catch (error) {
      if (!(error instanceof BookingError)) throw error;
      throw new AdminError(error.code === "invoice_unavailable"
        ? "La facture ne peut pas être créée. Indiquez l'IBAN dans les réglages."
        : "L'état de cette réservation ne le permet plus. Rechargez la page.");
    }
    refreshCalendarLater();
    const saved: string = isAccepted ? "Soutien accepté et facture créée." : "Soutien refusé et facture au prix habituel créée.";
    try {
      return `${saved} ${await sendAnswer(publicId, isAccepted)}`;
    } catch (error) {
      logger.error("The answer about a support could not be sent", { error, publicId });
      return isAccepted
        ? `${saved} Attention : le courriel n'est pas parti, le site réessaiera dans les 15 minutes.`
        : `${saved} Attention : le courriel n'est pas parti. Prévenez l'école et renvoyez-lui la facture.`;
    }
  });
}

/**
 * Tell a school the answer of the farm, with its invoice and, when accepted, its preparation sheet.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 * isAccepted (boolean): answer of the farm.
 *
 * Return :
 * A sentence about the email (Promise<string>)
 */
async function sendAnswer(publicId: string, isAccepted: boolean): Promise<string> {
  const reservation: Reservation = (await getReservation(getPool(), publicId))!;
  if (isAccepted) {
    const support: Support = (await getSupport(getPool(), reservation.id))!;
    await sendOnce(getPool(), support.id, "preparation_sent_at", async () => {
      await sendPreparation(getPool(), reservation, sendMail);
    }, "school_supports");
    return reservation.contact?.email ? "L'école reçoit la facture et la feuille de préparation." : NO_ADDRESS;
  }
  if (!reservation.contact?.email) return NO_ADDRESS;
  const invoice: Invoice = (await getInvoice(getPool(), reservation.id))!;
  await sendMail(attachInvoice(buildRefusalMail(reservation, invoice.replacesNumber), invoice, await buildInvoicePdf(invoice)));
  return "L'école reçoit la facture.";
}

/**
 * Read the texts shared by the settings and by one visit.
 *
 * Args :
 * form (FormData): submitted form.
 *
 * Return :
 * The texts, a missing or long one throws an AdminError (SheetTexts)
 */
function readSheetTexts(form: FormData): SheetTexts {
  return {
    theme: readLimitedText(form, "theme", "Thème de la visite", 200),
    goals: readLimitedText(form, "goals", "Objectifs pédagogiques", 300),
    badWeather: readLimitedText(form, "badWeather", "Mauvais temps", 200),
    clothing: readLimitedText(form, "clothing", "Équipement des élèves", 150),
  };
}

/**
 * Save the texts of the preparation sheet of one visit.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 * form (FormData): new texts.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveSheet(publicId: string, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await saveVisitTexts(getPool(), publicId, {
      ...readSheetTexts(form), programme: readLimitedText(form, "programme", "Programme", 1000),
    });
    return "Textes enregistrés. Renvoyez la feuille si l'école l'a déjà reçue.";
  });
}

/**
 * Send a sheet again, in its current state.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 * kind (SheetKind): which sheet.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function resendSheet(publicId: string, kind: SheetKind): Promise<ActionResult> {
  return runAction(async () => {
    const reservation: Reservation | null = await getReservation(getPool(), publicId);
    if (reservation?.status !== "confirmed" || reservation.support?.status !== "accepted") {
      throw new AdminError("Cette réservation n'a pas de feuille à envoyer.");
    }
    const isStatement: boolean = kind === "statement";
    if (isStatement && reservation.date > farmToday(new Date())) throw new AdminError("Le décompte ne part qu'après la visite.");
    const isSent: boolean = await (isStatement ? sendStatement : sendPreparation)(getPool(), reservation, sendMail);
    // The recurring task must not send the same sheet again
    await getPool().query(
      `UPDATE school_supports SET ${isStatement ? "statement_sent_at" : "preparation_sent_at"} = UTC_TIMESTAMP() WHERE reservation_id = ?`,
      [reservation.id],
    );
    return isSent ? `Feuille envoyée à ${reservation.contact?.email}.` : `Feuille créée. ${NO_ADDRESS}`;
  });
}

/**
 * Keep the sheet signed by the school and the farm.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 * form (FormData): uploaded file.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function uploadSignedSheet(publicId: string, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const file: FormDataEntryValue | null = form.get("file");
    if (!(file instanceof File)) throw new AdminError("Choisissez un fichier.");
    await addSignedDocument(getPool(), publicId, await prepareSignedFile(new Uint8Array(await file.arrayBuffer())));
    return "Document signé enregistré.";
  });
}

/**
 * Delete a signed sheet added by mistake.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 * id (number): document to delete.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function deleteSignedSheet(publicId: string, id: number): Promise<ActionResult> {
  return runAction(async () => {
    await removeSignedDocument(getPool(), publicId, Number(id));
    return "Document supprimé.";
  });
}

/**
 * Save the amounts of the support and the starting texts of the sheet.
 *
 * Args :
 * form (FormData): amounts and texts.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveSupportOptions(form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const readRate = (length: "day" | "half"): SupportRate => ({
      pupilCents: readAmount(form, `${length}Pupil`),
      cantonCents: readText(form, `${length}Canton`) ? readAmount(form, `${length}Canton`) : null,
    });
    await saveSupportSettings(getPool(), { day: readRate("day"), half: readRate("half") }, {
      ...readSheetTexts(form), welcome: readLimitedText(form, "welcome", "Début du programme", 200),
    });
    return "Réglages enregistrés. Les demandes déjà faites gardent leurs montants et leurs textes.";
  });
}
