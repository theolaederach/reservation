"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { findBan, getBannedMessage } from "@/lib/bans";
import type { Ban } from "@/lib/bans";
import { farmToday } from "@/lib/booking/time";
import { getVisitorHash } from "@/lib/current-visitor";
import { getPool } from "@/lib/db/pool";
import { getStagesPool } from "@/lib/db/stages-pool";
import { FARM } from "@/lib/farm";
import { logger } from "@/lib/logger";
import { sendMail } from "@/lib/mail/mailer";
import type { Mail } from "@/lib/mail/mailer";
import { buildApplicationMail, buildCandidateMail } from "@/lib/mail/stages";
import { createApplication, TooManyApplicationsError } from "@/lib/stages/applications";
import { CvError, deleteCv, getCvDirectory, saveCv } from "@/lib/stages/cv";
import type { StoredCv } from "@/lib/stages/cv";
import { listQuestions } from "@/lib/stages/questions";
import { readApplication, summariseQuestions, validateApplication } from "@/lib/stages/validation";
import type { ApplicationFields, FieldErrors, Question } from "@/lib/stages/validation";

/** Problems to show, with the new questions when the farm changed them in the meantime. */
export type SubmitResult = { errors: FieldErrors; message: string; questions?: Question[] };

const SAVE_FAILED = `Votre candidature n'a pas pu être enregistrée. Réessayez, ou contactez-nous au ${FARM.phone}.`;

/**
 * Store the CV of a form, when there is one.
 *
 * Args :
 * form (FormData): submitted form.
 *
 * Return :
 * The stored names, or null without a CV (Promise<StoredCv | null>)
 */
async function storeCv(form: FormData): Promise<StoredCv | null> {
  const file: FormDataEntryValue | null = form.get("cv");
  // An empty file field may still arrive as an empty file. The browser already refuses real empty files
  if (!(file instanceof File) || file.size === 0) return null;
  return saveCv(getCvDirectory(process.env), file);
}

/**
 * Send an email without ever failing.
 *
 * Args :
 * kind (string): name of the email in the logs.
 * id (number): application concerned.
 * build (function): writes the email.
 *
 * Return :
 * Nothing (Promise<void>)
 */
async function trySend(kind: string, id: number, build: () => Mail): Promise<void> {
  try {
    await sendMail(build());
  } catch (error) {
    logger.error("Internship email failed", { kind, id, error });
  }
}

/**
 * Check and save an application, notify by email, then open the thank-you page.
 *
 * Args :
 * form (FormData): submitted form.
 *
 * Return :
 * The problems to show. A success redirects instead (Promise<SubmitResult>)
 */
export async function submitApplication(form: FormData): Promise<SubmitResult> {
  let questions: Question[];
  try {
    questions = await listQuestions(getStagesPool());
  } catch (error) {
    logger.error("Internship database is unavailable", { error });
    return { errors: {}, message: SAVE_FAILED };
  }
  // An answer must never be stored under a question that the candidate did not read
  if (form.get("questions") !== summariseQuestions(questions)) {
    return { errors: {}, message: "La ferme vient de modifier les questions. Vérifiez vos réponses, puis envoyez à nouveau.", questions };
  }
  // The browser checks can be bypassed, so everything is checked again here
  const fields: ApplicationFields = readApplication(form, questions);
  const errors: FieldErrors = validateApplication(fields, questions, farmToday(new Date()));
  if (Object.keys(errors).length > 0) return { errors, message: "Certaines réponses sont à corriger." };

  try {
    // Checked before the CV is stored, so nothing is kept from a refused person
    const ban: Ban | null = await findBan(getPool(), {
      name: `${fields.firstName} ${fields.lastName}`, email: fields.email, phone: fields.phone,
    });
    if (ban) {
      logger.info("Internship application refused by the ban list", { banId: ban.id });
      return { errors: {}, message: await getBannedMessage(getPool()) };
    }
  } catch (error) {
    logger.error("Ban list could not be checked", { error });
    return { errors: {}, message: SAVE_FAILED };
  }

  let cv: StoredCv | null;
  try {
    cv = await storeCv(form);
  } catch (error) {
    if (error instanceof CvError) return { errors: { cv: error.message }, message: "" };
    logger.error("CV could not be stored", { error });
    return {
      errors: { cv: "Votre CV n'a pas pu être enregistré. Réessayez, ou retirez-le et envoyez-le plus tard par courriel." }, message: "",
    };
  }

  let id: number;
  try {
    id = await createApplication(getStagesPool(), fields, cv, await getVisitorHash());
  } catch (error) {
    // Never keep the file of an application that does not exist
    if (cv) await deleteCv(getCvDirectory(process.env), cv.filename).catch((cause: unknown) => logger.error("CV could not be deleted", { error: cause }));
    if (error instanceof TooManyApplicationsError) {
      return { errors: {}, message: "Vous avez envoyé plusieurs candidatures en peu de temps. Réessayez dans une heure." };
    }
    logger.error("Application could not be saved", { error });
    return { errors: {}, message: SAVE_FAILED };
  }

  const cvName: string | null = cv?.originalName ?? null;
  after(async () => {
    await trySend("farm", id, () => buildApplicationMail(id, fields, cvName, process.env.MAIL_NOTIFY || FARM.email));
    await trySend("candidate", id, () => buildCandidateMail(fields));
  });
  redirect("/stages/merci");
}
