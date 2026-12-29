"use server";

import { AdminError, readLimitedCount, readLimitedText, readText } from "@/lib/admin/forms";
import type { ActionResult } from "@/lib/admin/forms";
import { runAction } from "@/lib/admin/run-action";
import { getStagesPool } from "@/lib/db/stages-pool";
import { formatShortDate } from "@/lib/format";
import { logger } from "@/lib/logger";
import { sendMail } from "@/lib/mail/mailer";
import { buildCandidateReminderMail } from "@/lib/mail/stages";
import { APPLICATION_STATUS_LABELS, getApplication, saveNotes, setApplicationStatus, STATUSES } from "@/lib/stages/applications";
import type { Application, Status } from "@/lib/stages/applications";
import { addBlockedPeriod, deleteBlockedPeriod } from "@/lib/stages/periods";
import type { Period } from "@/lib/stages/periods";
import { addQuestion, deleteQuestion, moveQuestion, updateQuestion } from "@/lib/stages/questions";
import type { QuestionContent } from "@/lib/stages/questions";
import { saveTemplate, TEMPLATE_KINDS } from "@/lib/stages/templates";
import type { TemplateKind } from "@/lib/stages/templates";
import { MAX_ANSWER_LENGTH } from "@/lib/stages/validation";

export type StatusResult = ActionResult & { conflicts: string[] };

/**
 * Change the status of an application. Overlapping periods ask for a second confirmation.
 *
 * Args :
 * id (number): identifier of the application.
 * status (Status): new status.
 * isConflictAccepted (boolean): true after the second confirmation.
 *
 * Return :
 * The result, with the overlapping periods when there are some (Promise<StatusResult>)
 */
export async function changeStatus(id: number, status: Status, isConflictAccepted: boolean): Promise<StatusResult> {
  let conflicts: string[] = [];
  const result: ActionResult = await runAction(async () => {
    if (!STATUSES.includes(status)) throw new AdminError("Ce statut n'existe pas.");
    const periods: Period[] = await setApplicationStatus(getStagesPool(), Number(id), status, isConflictAccepted === true);
    conflicts = periods.map(({ label, start, end }) => `${label}, du ${formatShortDate(start)} au ${formatShortDate(end)}`);
    if (conflicts.length > 0) throw new AdminError("Ce stage chevauche une période déjà prise. Le statut n'a pas changé.");
    return `Nouveau statut : ${APPLICATION_STATUS_LABELS[status].toLowerCase()}. Aucun courriel n'a été envoyé.`;
  });
  return { ...result, conflicts };
}

/**
 * Save the private notes about an application.
 *
 * Args :
 * id (number): identifier of the application.
 * form (FormData): form with the notes.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function changeNotes(id: number, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await saveNotes(getStagesPool(), Number(id), readLimitedText(form, "notes", "Notes", 5000, false));
    return "Les notes sont enregistrées.";
  });
}

/**
 * Send a free message to a candidate.
 *
 * Args :
 * id (number): identifier of the application.
 * form (FormData): form with the message.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function sendCandidateMessage(id: number, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const message: string = readLimitedText(form, "message", "Message", 5000);
    if (message.length < 5) throw new AdminError("Écrivez au moins 5 caractères.");
    const application: Application | null = await getApplication(getStagesPool(), Number(id));
    if (!application) throw new AdminError("Cette candidature n'existe plus.");
    try {
      await sendMail(buildCandidateReminderMail(application, message));
    } catch (error) {
      logger.error("Internship email failed", { kind: "message", id: application.id, error });
      throw new AdminError("Le courriel n'est pas parti. Réessayez plus tard.");
    }
    return `Le message est envoyé à ${application.email}.`;
  });
}

/**
 * Block a period for internships.
 *
 * Args :
 * form (FormData): label, dates and colour.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function blockPeriod(form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await addBlockedPeriod(getStagesPool(), {
      label: readLimitedText(form, "label", "Libellé public", 255), start: readText(form, "start"), end: readText(form, "end"),
      color: readText(form, "color"),
    });
    return "La période est bloquée.";
  });
}

/**
 * Delete a blocked period.
 *
 * Args :
 * id (number): identifier of the period.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function unblockPeriod(id: number): Promise<ActionResult> {
  return runAction(async () => {
    await deleteBlockedPeriod(getStagesPool(), Number(id));
    return "La période est supprimée.";
  });
}

/**
 * Save an email template.
 *
 * Args :
 * kind (TemplateKind): template to change.
 * form (FormData): subject and text.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function changeTemplate(kind: TemplateKind, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    if (!TEMPLATE_KINDS.includes(kind)) throw new AdminError("Ce modèle n'existe pas.");
    await saveTemplate(getStagesPool(), kind, {
      subject: readLimitedText(form, "subject", "Objet", 500), body: readLimitedText(form, "body", "Texte", 10_000),
    });
    return "Le modèle est enregistré.";
  });
}

/**
 * Read the fields of a question.
 *
 * Args :
 * form (FormData): submitted form.
 *
 * Return :
 * The content of the question (QuestionContent)
 */
function readQuestion(form: FormData): QuestionContent {
  return {
    label: readLimitedText(form, "label", "Question", 500),
    help: readLimitedText(form, "help", "Explication", 1000, false),
    placeholder: readLimitedText(form, "placeholder", "Exemple", 300, false),
    minLength: readLimitedCount(form, "minLength", "Nombre minimal de caractères", [0, MAX_ANSWER_LENGTH]),
  };
}

/**
 * Add a question to the form.
 *
 * Args :
 * form (FormData): content of the question.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function createQuestion(form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await addQuestion(getStagesPool(), readQuestion(form));
    return "La question est ajoutée à la fin du formulaire.";
  });
}

/**
 * Change a question of the form.
 *
 * Args :
 * id (number): identifier of the question.
 * form (FormData): new content.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function changeQuestion(id: number, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await updateQuestion(getStagesPool(), Number(id), readQuestion(form));
    return "La question est enregistrée.";
  });
}

/**
 * Move a question one place.
 *
 * Args :
 * id (number): identifier of the question.
 * offset (-1 | 1): -1 to move up, 1 to move down.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function shiftQuestion(id: number, offset: -1 | 1): Promise<ActionResult> {
  return runAction(async () => {
    await moveQuestion(getStagesPool(), Number(id), offset === -1 ? -1 : 1);
    return "La question est déplacée.";
  });
}

/**
 * Delete a question of the form.
 *
 * Args :
 * id (number): identifier of the question.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function removeQuestion(id: number): Promise<ActionResult> {
  return runAction(async () => {
    await deleteQuestion(getStagesPool(), Number(id));
    return "La question est supprimée.";
  });
}
