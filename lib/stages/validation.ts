import { isValidEmail, isValidPhone } from "../booking/contact.ts";
import { addDays, isValidDate } from "../booking/time.ts";

// Shared by the browser and the server: import nothing that only works on the server

export const DEFAULT_MIN_LENGTH = 20;
export const MAX_ANSWER_LENGTH = 3000;
export const MIN_AGE = 14;
export const USUAL_MAX_AGE = 30;
export const MIN_DAYS = 21;
export const MAX_DAYS = 92;
export const NOTICE_DAYS = 3;
export const MAX_CV_BYTES = 5 * 1024 * 1024;
export const CV_EXTENSIONS = ["pdf", "doc", "docx"] as const;

export type CvExtension = (typeof CV_EXTENSIONS)[number];

export const SITUATIONS: string[] = [
  "Étudiant·e", "En formation professionnelle", "En reconversion professionnelle", "En recherche d'emploi", "En activité", "Autre",
];

export const FRENCH_LEVELS: [string, string][] = [
  ["A1", "A1 - Débutant"], ["A2", "A2 - Élémentaire (minimum requis)"], ["B1", "B1 - Intermédiaire"],
  ["B2", "B2 - Avancé"], ["C1", "C1 - Courant"], ["C2", "C2 - Maîtrise"],
];

/** Question of the form. A minimum length of 0 makes the answer optional. */
export type Question = { id: number; label: string; help: string; placeholder: string; minLength: number };
/** Answer, with the question as the candidate read it. */
export type Answer = { question: string; answer: string };

const CONDITIONS = ["noSmoking", "noVegetarian", "noPet"] as const;
const COMMITMENTS = ["physical", "rules", "notTourist"] as const;
const DETAILS = [
  "firstName", "lastName", "birthDate", "email", "phone", "address", "nationality", "motherTongue", "frenchLevel", "situation",
] as const;

type TextName = (typeof DETAILS)[number] | "startDate" | "endDate";
type BoxName = (typeof CONDITIONS)[number] | (typeof COMMITMENTS)[number] | "consent";

export type QuestionName = `question-${number}`;
export type FieldName = TextName | BoxName | QuestionName | "cv";
export type ApplicationFields = Record<TextName, string> & Record<BoxName, boolean> & { answers: Answer[] };
export type FieldErrors = Partial<Record<FieldName, string>>;

/**
 * Name the form field of a question.
 *
 * Args :
 * question (Question): question of the form.
 *
 * Return :
 * The name of its field (QuestionName)
 */
export function questionName(question: Question): QuestionName {
  return `question-${question.id}`;
}

/**
 * List the fields of each step.
 *
 * Args :
 * questions (Question[]): questions of the form.
 *
 * Return :
 * The names, in page order (FieldName[][])
 */
export function listStepFields(questions: Question[]): FieldName[][] {
  return [[...CONDITIONS], [...DETAILS], questions.map(questionName), [...COMMITMENTS], ["startDate", "endDate", "cv", "consent"]];
}

/**
 * Summarise the questions, to detect a change while a candidate fills in the form.
 *
 * Args :
 * questions (Question[]): questions of the form.
 *
 * Return :
 * A text that differs as soon as the questions or their order differ (string)
 */
export function summariseQuestions(questions: Question[]): string {
  return JSON.stringify(questions.map(({ id, label, help, minLength }) => [id, label, help, minLength]));
}

/** Longest text of the short fields, within the size of their columns. */
export const MAX_LENGTHS = { firstName: 100, lastName: 100, address: 300, nationality: 100, motherTongue: 100 } as const;

/**
 * Read and clean the fields of an application.
 *
 * Args :
 * form (FormData): submitted form.
 * questions (Question[]): questions of the form.
 *
 * Return :
 * The cleaned values. The French level is empty for native speakers (ApplicationFields)
 */
export function readApplication(form: FormData, questions: Question[]): ApplicationFields {
  const text = (name: TextName | QuestionName): string => {
    const value: FormDataEntryValue | null = form.get(name);
    return typeof value === "string" ? value.trim() : "";
  };
  const line = (name: TextName): string => text(name).replace(/\s+/g, " ");
  // Browsers send line breaks as CRLF, which would count twice
  const answers: Answer[] = questions.map((question) => ({
    question: question.label, answer: text(questionName(question)).replace(/\r\n?/g, "\n"),
  }));
  const box = (name: BoxName): boolean => form.get(name) === "on";
  const motherTongue: string = line("motherTongue");
  return {
    noSmoking: box("noSmoking"), noVegetarian: box("noVegetarian"), noPet: box("noPet"),
    firstName: line("firstName"), lastName: line("lastName"), birthDate: text("birthDate"),
    email: text("email").toLowerCase(), phone: line("phone"), address: line("address"),
    nationality: line("nationality"), motherTongue,
    frenchLevel: isFrench(motherTongue) ? "" : text("frenchLevel"),
    situation: text("situation"),
    answers,
    physical: box("physical"), rules: box("rules"), notTourist: box("notTourist"),
    startDate: text("startDate"), endDate: text("endDate"), consent: box("consent"),
  };
}

/**
 * Tell whether a mother tongue is French.
 *
 * Args :
 * language (string): text typed by the candidate.
 *
 * Return :
 * True for French (boolean)
 */
export function isFrench(language: string): boolean {
  return ["français", "francais", "french", "fr"].includes(language.trim().normalize("NFC").toLowerCase());
}

/**
 * Compute an age.
 *
 * Args :
 * birthDate (string): date as "YYYY-MM-DD".
 * today (string): current date as "YYYY-MM-DD".
 *
 * Return :
 * The age in full years (number)
 */
export function computeAge(birthDate: string, today: string): number {
  const years: number = Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4));
  // The birthday of this year is still to come
  return today.slice(5) < birthDate.slice(5) ? years - 1 : years;
}

/**
 * Count the days between two dates.
 *
 * Args :
 * start (string): first date as "YYYY-MM-DD".
 * end (string): last date as "YYYY-MM-DD".
 *
 * Return :
 * The difference in days, NaN when a date is not valid (number)
 */
export function countDays(start: string, end: string): number {
  if (!isValidDate(start) || !isValidDate(end)) return NaN;
  return Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000);
}

/**
 * Write the length of an internship.
 *
 * Args :
 * days (number): length in days.
 *
 * Return :
 * The length, such as "30 jours (4 semaines et 2 jours)" (string)
 */
export function describeDuration(days: number): string {
  const rest: number = days % 7;
  const weeks: string = `${Math.floor(days / 7)} semaines`;
  return `${days} jours (${weeks}${rest > 0 ? ` et ${rest} jour${rest > 1 ? "s" : ""}` : ""})`;
}

/**
 * Find the accepted type of a CV from its name.
 *
 * Args :
 * name (string): name of the file.
 *
 * Return :
 * The extension, or null when it is refused (CvExtension | null)
 */
export function readCvExtension(name: string): CvExtension | null {
  const extension: string = name.split(".").at(-1)?.toLowerCase() ?? "";
  return CV_EXTENSIONS.find((accepted) => accepted === extension) ?? null;
}

/**
 * Check the name and the size of a CV, without reading it.
 *
 * Args :
 * file (object): name and size in bytes.
 *
 * Return :
 * The problem in French, or null (string | null)
 */
export function checkCv(file: { name: string; size: number }): string | null {
  if (!readCvExtension(file.name)) return "Choisissez un fichier PDF, DOC ou DOCX.";
  if (file.size > MAX_CV_BYTES) return "Le fichier dépasse 5 Mo.";
  return file.size === 0 ? "Ce fichier est vide." : null;
}

/**
 * Check every field of an application.
 *
 * Args :
 * fields (ApplicationFields): cleaned values.
 * questions (Question[]): questions of the form, in the order of the answers.
 * today (string): current date at the farm.
 *
 * Return :
 * One French message per invalid field, empty when all are valid (FieldErrors)
 */
export function validateApplication(fields: ApplicationFields, questions: Question[], today: string): FieldErrors {
  const errors: FieldErrors = {};
  for (const name of CONDITIONS) if (!fields[name]) errors[name] = "Cette condition est obligatoire.";
  for (const name of COMMITMENTS) if (!fields[name]) errors[name] = "Cet engagement est obligatoire.";
  if (!fields.consent) errors.consent = "Votre accord est nécessaire pour envoyer la candidature.";

  for (const [name, limit] of Object.entries(MAX_LENGTHS) as [keyof typeof MAX_LENGTHS, number][]) {
    if (!fields[name]) errors[name] = "Remplissez ce champ.";
    else if (fields[name].length > limit) errors[name] = `Limitez ce champ à ${limit} caractères.`;
  }
  if (!isValidEmail(fields.email)) errors.email = "Indiquez une adresse complète, par exemple nom@exemple.ch.";
  if (!isValidPhone(fields.phone)) errors.phone = "Indiquez un numéro complet, par exemple +41 79 123 45 67.";
  if (!SITUATIONS.includes(fields.situation)) errors.situation = "Choisissez votre situation.";
  if (fields.motherTongue && !isFrench(fields.motherTongue) && !FRENCH_LEVELS.some(([level]) => level === fields.frenchLevel)) {
    errors.frenchLevel = "Choisissez votre niveau de français.";
  }
  const age: number = isValidDate(fields.birthDate) ? computeAge(fields.birthDate, today) : NaN;
  if (!(age >= 0 && age <= 110)) errors.birthDate = "Indiquez votre date de naissance.";
  else if (age < MIN_AGE) errors.birthDate = `Il faut avoir au moins ${MIN_AGE} ans.`;

  for (const [index, question] of questions.entries()) {
    const length: number = fields.answers[index]?.answer.length ?? 0;
    if (length < question.minLength) {
      errors[questionName(question)] = question.minLength === 1 ? "Répondez à cette question." : `Écrivez au moins ${question.minLength} caractères.`;
    } else if (length > MAX_ANSWER_LENGTH) errors[questionName(question)] = `Limitez votre réponse à ${MAX_ANSWER_LENGTH} caractères.`;
  }

  const days: number = countDays(fields.startDate, fields.endDate);
  if (!isValidDate(fields.startDate)) errors.startDate = "Indiquez la date de début.";
  else if (fields.startDate < addDays(today, NOTICE_DAYS)) errors.startDate = `Le stage commence au plus tôt dans ${NOTICE_DAYS} jours.`;
  if (!isValidDate(fields.endDate)) errors.endDate = "Indiquez la date de fin.";
  else if (days < MIN_DAYS) errors.endDate = `Le stage dure au moins 3 semaines (${MIN_DAYS} jours).`;
  else if (days > MAX_DAYS) errors.endDate = `Le stage dure au plus 3 mois (${MAX_DAYS} jours).`;
  return errors;
}

export type DatedPeriod = { start: string; end: string };

/**
 * Tell whether two periods share at least one day.
 *
 * Args :
 * first (DatedPeriod): first period, last day included.
 * second (DatedPeriod): second period, last day included.
 *
 * Return :
 * True when they overlap (boolean)
 */
export function isOverlapping(first: DatedPeriod, second: DatedPeriod): boolean {
  return first.start <= second.end && first.end >= second.start;
}
