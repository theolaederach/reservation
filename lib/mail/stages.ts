import { appUrl } from "../app-url.ts";
import { FARM } from "../farm.ts";
import { formatDate, formatShortDate } from "../format.ts";
import type { ApplicationLine } from "../stages/applications.ts";
import { countDays, describeDuration } from "../stages/validation.ts";
import type { ApplicationFields } from "../stages/validation.ts";
import type { Mail } from "./mailer.ts";
import { composeMail } from "./reservation.ts";

const SIGNATURE: string[] = [`Pour toute question : ${FARM.phone} ou ${FARM.email}`, `${FARM.name}, ${FARM.owner}`];

/**
 * Write the dates of an internship.
 *
 * Args :
 * start (string): first day as "YYYY-MM-DD".
 * end (string): last day as "YYYY-MM-DD".
 *
 * Return :
 * The period with its length (string)
 */
function describePeriod(start: string, end: string): string {
  return `Du ${formatDate(start)} au ${formatDate(end)}\n${describeDuration(countDays(start, end))}`;
}

/**
 * Write the notification sent to the farm for a new application.
 *
 * Args :
 * id (number): identifier of the application.
 * fields (ApplicationFields): values sent by the candidate.
 * cvName (string | null): name of the CV.
 * to (string): address of the farm.
 *
 * Return :
 * The email, whose answers go to the candidate (Mail)
 */
export function buildApplicationMail(id: number, fields: ApplicationFields, cvName: string | null, to: string): Mail {
  const name: string = `${fields.firstName} ${fields.lastName}`;
  const mail: Mail = composeMail(
    to,
    `Nouvelle candidature de stage - ${name}, du ${formatShortDate(fields.startDate)} au ${formatShortDate(fields.endDate)}`,
    ["Une nouvelle candidature de stage est arrivée."],
    [
      ["Candidat·e", name],
      ["Courriel", fields.email],
      ["Téléphone", fields.phone],
      ["Naissance", formatShortDate(fields.birthDate)],
      ["Nationalité", fields.nationality],
      ["Situation", fields.situation],
      ["Période", describePeriod(fields.startDate, fields.endDate)],
      ...fields.answers.map(({ question, answer }, index) => [`Question ${index + 1}`, `${question}\n→ ${answer || "Sans réponse"}`]),
      ["CV", cvName ?? "Pas de CV"],
    ],
    [],
    { label: "Voir la candidature", url: appUrl(`/admin/stages/${id}`) },
  );
  return { ...mail, replyTo: fields.email };
}

/**
 * Write the confirmation sent to the candidate.
 *
 * Args :
 * fields (ApplicationFields): values sent by the candidate.
 *
 * Return :
 * The email (Mail)
 */
export function buildCandidateMail(fields: ApplicationFields): Mail {
  return composeMail(
    fields.email,
    "Candidature de stage bien reçue - Ferme Les Biolles",
    [`Bonjour ${fields.firstName},`, "Nous avons bien reçu votre candidature pour un stage à la ferme."],
    [["Période souhaitée", describePeriod(fields.startDate, fields.endDate)]],
    ["Nous l'examinerons avec attention et vous recontacterons dans les meilleurs délais, par courriel ou par téléphone.", ...SIGNATURE],
  );
}

/**
 * Write a free message from the farm to a candidate.
 *
 * Args :
 * application (ApplicationLine): application concerned.
 * message (string): text written by the admin.
 *
 * Return :
 * The email (Mail)
 */
export function buildCandidateReminderMail(application: ApplicationLine, message: string): Mail {
  return composeMail(
    application.email,
    "Votre candidature de stage - Ferme Les Biolles",
    [`Bonjour ${application.firstName},`, ...message.split(/\n+/)],
    [["Période souhaitée", describePeriod(application.start, application.end)]],
    SIGNATURE,
  );
}
