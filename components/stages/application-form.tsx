"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { FormEvent, InputHTMLAttributes, ReactNode } from "react";
import { submitApplication } from "@/app/stages/actions";
import type { SubmitResult } from "@/app/stages/actions";
import { addDays, isValidDate } from "@/lib/booking/time";
import { formatDate } from "@/lib/format";
import type { PublicPeriod } from "@/lib/stages/periods";
import {
  checkCv, computeAge, countDays, describeDuration, FRENCH_LEVELS, isFrench, isOverlapping, listStepFields, MAX_ANSWER_LENGTH, MAX_DAYS,
  MAX_LENGTHS, NOTICE_DAYS, questionName, readApplication, SITUATIONS, summariseQuestions, USUAL_MAX_AGE, validateApplication,
} from "@/lib/stages/validation";
import type { FieldErrors, FieldName, Question } from "@/lib/stages/validation";

const STEPS: string[] = ["Conditions", "Coordonnées", "Questions", "Engagements", "Dates et CV"];
const QUESTION_STEP = 2;
const INPUT_STYLE = "mt-1 min-h-11 w-full rounded-md border border-bark bg-white px-3 py-2.5 aria-invalid:border-red-800 file:mr-3 file:rounded-md file:bg-meadow-light file:px-3 file:py-1";
const NOTICE_STYLE = "rounded-md bg-meadow-light p-4";

type Box = { name: FieldName; title: string; detail: string };

const CONDITIONS: Box[] = [
  { name: "noSmoking", title: "Je confirme ne pas être fumeur·se", detail: "Le tabac n'est pas autorisé dans l'exploitation ni dans le logement." },
  { name: "noVegetarian", title: "Je confirme ne pas être végétarien·ne", detail: "Les repas sont pris en famille, en accord avec notre mode d'élevage." },
  { name: "noPet", title: "Je confirme ne pas souhaiter amener un animal de compagnie", detail: "Aucun animal domestique n'est admis sur l'exploitation." },
];

const COMMITMENTS: Box[] = [
  { name: "physical", title: "Je comprends que ce stage implique un travail physique quotidien", detail: "40 à 48 heures par semaine, des tâches répétitives et parfois salissantes." },
  { name: "rules", title: "Je comprends que je dois respecter les consignes strictement", detail: "Les règles de sécurité et d'hygiène avec les animaux ne sont pas négociables." },
  { name: "notTourist", title: "Je comprends que ce n'est pas un stage touristique", detail: "Je m'engage à participer activement au travail, et non à l'observer." },
];

/**
 * Read a form and check its fields, CV included.
 *
 * Args :
 * form (HTMLFormElement): form to check.
 * questions (Question[]): questions of the form.
 * today (string): current date at the farm.
 *
 * Return :
 * One message per invalid field (FieldErrors)
 */
function checkForm(form: HTMLFormElement, questions: Question[], today: string): FieldErrors {
  const data = new FormData(form);
  const errors: FieldErrors = validateApplication(readApplication(data, questions), questions, today);
  const file: FormDataEntryValue | null = data.get("cv");
  const problem: string | null = file instanceof File && file.name ? checkCv(file) : null;
  return problem ? { ...errors, cv: problem } : errors;
}

/**
 * Link a field to its error message for screen readers.
 *
 * Args :
 * name (FieldName): name of the field.
 * errors (FieldErrors): current errors.
 *
 * Return :
 * The attributes of the field (object)
 */
function describeError(name: FieldName, errors: FieldErrors): { id: string; name: string; "aria-invalid"?: true; "aria-describedby"?: string } {
  return errors[name] ? { id: name, name, "aria-invalid": true, "aria-describedby": `${name}-error` } : { id: name, name };
}

/**
 * Error message of a field.
 *
 * Args :
 * name (FieldName): name of the field.
 * errors (FieldErrors): current errors.
 *
 * Return :
 * The message, or nothing (JSX.Element | null)
 */
function ErrorText({ name, errors }: { name: FieldName; errors: FieldErrors }) {
  return errors[name] ? <p id={`${name}-error`} className="mt-1 text-sm text-red-900">{errors[name]}</p> : null;
}

/**
 * Label, help and error around a field.
 *
 * Args :
 * name (FieldName): name of the field.
 * label (string): visible name.
 * help (string | undefined): advice shown under the label.
 * errors (FieldErrors): current errors.
 * children (ReactNode): the field.
 *
 * Return :
 * The block (JSX.Element)
 */
function Labelled({ name, label, help, errors, children }: {
  name: FieldName; label: string; help?: string; errors: FieldErrors; children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={name} className="font-bold">{label}</label>
      {help && <p className="text-sm">{help}</p>}
      {children}
      <ErrorText name={name} errors={errors} />
    </div>
  );
}

/**
 * Labelled input on one line.
 *
 * Args :
 * name (FieldName): name of the field.
 * label (string): visible name.
 * help (string | undefined): advice shown under the label.
 * errors (FieldErrors): current errors.
 * props (InputHTMLAttributes): attributes of the input.
 *
 * Return :
 * The field (JSX.Element)
 */
function TextInput({ name, label, help, errors, ...props }: {
  name: FieldName; label: string; help?: string; errors: FieldErrors;
} & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Labelled name={name} label={label} help={help} errors={errors}>
      <input {...props} {...describeError(name, errors)} className={INPUT_STYLE} />
    </Labelled>
  );
}

/**
 * Large boxes that must all be ticked.
 *
 * Args :
 * boxes (Box[]): name, title and detail of each box.
 * errors (FieldErrors): current errors.
 *
 * Return :
 * The boxes (JSX.Element)
 */
function RequiredBoxes({ boxes, errors }: { boxes: Box[]; errors: FieldErrors }) {
  return (
    <div className="space-y-3">
      {boxes.map(({ name, title, detail }) => (
        <div key={name}>
          <label className="flex cursor-pointer gap-3 rounded-md border border-bark p-4 has-checked:bg-meadow-light">
            <input type="checkbox" {...describeError(name, errors)} className="mt-0.5 size-5 shrink-0 accent-bark" />
            <span>
              <strong className="block">{title}</strong>
              <span className="text-sm">{detail}</span>
            </span>
          </label>
          <ErrorText name={name} errors={errors} />
        </div>
      ))}
    </div>
  );
}

/**
 * One step of the form. A hidden step keeps its answers.
 *
 * Args :
 * index (number): position, from 0.
 * current (number): visible step.
 * title (string): title of the step.
 * children (ReactNode): fields.
 *
 * Return :
 * The step (JSX.Element)
 */
function Step({ index, current, title, children }: { index: number; current: number; title: string; children: ReactNode }) {
  return (
    <section hidden={index !== current} aria-labelledby={`step-${index}`} className="space-y-5">
      <h2 id={`step-${index}`} tabIndex={-1} className="text-2xl outline-none sm:text-3xl">{title}</h2>
      {children}
    </section>
  );
}

/**
 * Internship application in 5 steps, sent at once at the end.
 *
 * Args :
 * today (string): current date at the farm.
 * periods (PublicPeriod[]): periods that are not available.
 * questions (Question[]): questions of the third step.
 *
 * Return :
 * The form (JSX.Element)
 */
export function ApplicationForm({ today, periods, questions: initialQuestions }: {
  today: string; periods: PublicPeriod[]; questions: Question[];
}) {
  const [questions, setQuestions] = useState<Question[]>(initialQuestions);
  const [step, setStep] = useState<number>(0);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string>("");
  // A new object each time, so the same element can receive the focus twice
  const [focus, setFocus] = useState<{ id: string } | null>(null);
  const [motherTongue, setMotherTongue] = useState<string>("");
  const [birthDate, setBirthDate] = useState<string>("");
  const [start, setStart] = useState<string>("");
  const [end, setEnd] = useState<string>("");
  const [isPending, startTransition] = useTransition();

  // Runs after the step is visible: a hidden element cannot receive the focus
  useEffect(() => {
    if (focus) document.getElementById(focus.id)?.focus();
  }, [focus]);

  const isLast: boolean = step === STEPS.length - 1;
  const days: number = countDays(start, end);
  const conflicts: PublicPeriod[] = days >= 0 ? periods.filter((period) => isOverlapping(period, { start, end })) : [];
  const isOlder: boolean = isValidDate(birthDate) && computeAge(birthDate, today) > USUAL_MAX_AGE;
  const earliest: string = addDays(today, NOTICE_DAYS);

  const goTo = (index: number): void => {
    setStep(index);
    setFocus({ id: `step-${index}` });
  };

  /** Show the errors and open the first step that has one. Returns true when there is none. */
  const showErrors = (found: FieldErrors, lastStep: number): boolean => {
    const stepFields: FieldName[][] = listStepFields(questions);
    const wrongStep: number = stepFields.findIndex((names, index) => index <= lastStep && names.some((name) => found[name]));
    // Later steps are not filled in yet, so their errors would be confusing
    const visible: FieldName[] = stepFields.slice(0, lastStep + 1).flat();
    setErrors(Object.fromEntries(visible.filter((name) => found[name]).map((name) => [name, found[name]])));
    if (wrongStep === -1) return true;
    setStep(wrongStep);
    setFocus({ id: stepFields[wrongStep].find((name) => found[name]) ?? `step-${wrongStep}` });
    return false;
  };

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    // The action prop of a form would erase the answers after an error
    event.preventDefault();
    const element: HTMLFormElement = event.currentTarget;
    setMessage("");
    if (!showErrors(checkForm(element, questions, today), step)) return;
    if (!isLast) {
      goTo(step + 1);
      return;
    }
    startTransition(async () => {
      try {
        const data = new FormData(element);
        const file: FormDataEntryValue | null = data.get("cv");
        // An empty file field would reach the server as a file with a made-up name
        if (file instanceof File && !file.name) data.delete("cv");
        const result: SubmitResult | undefined = await submitApplication(data);
        // Nothing comes back when the server opens the thank-you page
        if (!result) return;
        if (result.questions) {
          // Answers to the questions that remain are kept
          setQuestions(result.questions);
          goTo(QUESTION_STEP);
        } else showErrors(result.errors, STEPS.length - 1);
        setMessage(result.message);
      } catch (error) {
        // The server opens the thank-you page with a special error, which Next.js must receive
        unstable_rethrow(error);
        console.error("Application could not be sent", error);
        setMessage("L'envoi a échoué. Vérifiez votre connexion, puis réessayez : vos réponses sont conservées.");
      }
    });
  };

  return (
    // The method keeps the answers out of the address if the script is not ready
    <form method="post" onSubmit={submit} noValidate className="mt-8 rounded-lg bg-white p-5 shadow-xl sm:p-8">
      <ol aria-label="Progression" className="mb-8 grid grid-cols-5 gap-1 sm:gap-2">
        {STEPS.map((title, index) => (
          <li key={title} aria-current={index === step ? "step" : undefined} className="text-center text-sm">
            <span className={`block h-2 rounded-sm ${index <= step ? "bg-bark" : "bg-bark/20"}`} />
            <span className={`mt-2 hidden sm:block ${index === step ? "font-bold" : ""}`}>{index + 1}. {title}</span>
            <span className="sr-only sm:hidden">{title}</span>
          </li>
        ))}
      </ol>
      <p aria-hidden className="-mt-5 mb-5 text-sm sm:hidden">Étape {step + 1} sur {STEPS.length}</p>

      <Step index={0} current={step} title="Conditions préalables">
        <p>
          Notre ferme accueille des stagiaires <strong>non-fumeur·ses</strong>, <strong>non-végétarien·nes</strong> et{" "}
          <strong>sans animaux de compagnie</strong>. Ces règles servent au bon fonctionnement de l&apos;exploitation et à la
          cohabitation en famille. Elles ne sont pas négociables.
        </p>
        <RequiredBoxes boxes={CONDITIONS} errors={errors} />
      </Step>

      <Step index={1} current={step} title="Vos coordonnées">
        <div className="grid gap-5 sm:grid-cols-2">
          <TextInput name="firstName" label="Prénom" autoComplete="given-name" maxLength={MAX_LENGTHS.firstName} errors={errors} />
          <TextInput name="lastName" label="Nom" autoComplete="family-name" maxLength={MAX_LENGTHS.lastName} errors={errors} />
          <TextInput name="birthDate" label="Date de naissance" type="date" autoComplete="bday" max={today} errors={errors} onChange={(event) => setBirthDate(event.target.value)} />
          <TextInput name="email" label="Adresse courriel" type="email" autoComplete="email" maxLength={254} errors={errors} />
          <TextInput name="phone" label="Téléphone" type="tel" autoComplete="tel" maxLength={30} errors={errors} />
          <TextInput name="nationality" label="Nationalité" maxLength={MAX_LENGTHS.nationality} errors={errors} />
          <div className="sm:col-span-2">
            <TextInput name="address" label="Adresse complète" help="Rue, NPA, ville et pays" autoComplete="street-address" maxLength={MAX_LENGTHS.address} errors={errors} />
          </div>
          <TextInput name="motherTongue" label="Langue maternelle" maxLength={MAX_LENGTHS.motherTongue} errors={errors} onChange={(event) => setMotherTongue(event.target.value)} />
          {motherTongue.trim() && !isFrench(motherTongue) && (
            <Labelled name="frenchLevel" label="Niveau de français" errors={errors}>
              <select {...describeError("frenchLevel", errors)} defaultValue="" className={INPUT_STYLE}>
                <option value="">Choisissez</option>
                {FRENCH_LEVELS.map(([level, label]) => <option key={level} value={level}>{label}</option>)}
              </select>
            </Labelled>
          )}
          <Labelled name="situation" label="Situation actuelle" errors={errors}>
            <select {...describeError("situation", errors)} defaultValue="" className={INPUT_STYLE}>
              <option value="">Choisissez</option>
              {SITUATIONS.map((situation) => <option key={situation}>{situation}</option>)}
            </select>
          </Labelled>
        </div>
        {isOlder && (
          <p role="status" className={NOTICE_STYLE}>
            Le stage est surtout destiné aux 16 à 25 ans. Votre candidature sera néanmoins examinée.
          </p>
        )}
      </Step>

      <Step index={2} current={step} title="Questions sur le stage">
        <p>
          Répondez avec vos propres mots, en {MAX_ANSWER_LENGTH} caractères au maximum par réponse. Il n&apos;y a pas de
          mauvaise réponse : nous cherchons à comprendre votre profil et votre motivation.
        </p>
        <p className={NOTICE_STYLE}>
          Le stage implique un <strong>travail physique quotidien</strong> de 40 à 48 heures par semaine : soins aux animaux, travaux
          agricoles, aide aux visiteurs. Ce n&apos;est pas un stage d&apos;observation.
        </p>
        <input type="hidden" name="questions" value={summariseQuestions(questions)} />
        {questions.map((question, index) => {
          const name: FieldName = questionName(question);
          const minimum: string = question.minLength > 1 ? `${question.minLength} caractères au minimum.` : "";
          return (
            <Labelled
              key={name} name={name} errors={errors} label={`${index + 1}. ${question.label}${question.minLength === 0 ? " (facultatif)" : ""}`}
              help={[question.help, minimum].filter(Boolean).join(" ")}
            >
              <textarea {...describeError(name, errors)} rows={4} maxLength={MAX_ANSWER_LENGTH} placeholder={question.placeholder} className={INPUT_STYLE} />
            </Labelled>
          );
        })}
      </Step>

      <Step index={3} current={step} title="Vos engagements">
        <p>En cochant ces cases, vous confirmez avoir compris la nature de ce stage.</p>
        <RequiredBoxes boxes={COMMITMENTS} errors={errors} />
      </Step>

      <Step index={4} current={step} title="Période souhaitée et CV">
        <p>Le stage dure de 3 semaines à 3 mois. Les dates sont indicatives : nous les confirmerons ensemble si votre candidature est retenue.</p>
        <div>
          <h3 className="text-lg font-semibold">Périodes déjà indisponibles</h3>
          {periods.length === 0 && <p className="mt-1">Aucune pour le moment.</p>}
          <ul className="mt-2 space-y-1">
            {periods.map((period, index) => (
              <li key={index} className="flex gap-3">
                <span aria-hidden className="mt-1.5 size-3 shrink-0 rounded-sm" style={{ backgroundColor: period.color }} />
                <span>Du {formatDate(period.start)} au {formatDate(period.end)} : {period.label}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextInput name="startDate" label="Date de début" type="date" min={earliest} errors={errors} onChange={(event) => setStart(event.target.value)} />
          <TextInput name="endDate" label="Date de fin" type="date" min={start || earliest} max={isValidDate(start) ? addDays(start, MAX_DAYS) : undefined} errors={errors} onChange={(event) => setEnd(event.target.value)} />
        </div>
        <div role="status" className="space-y-3">
          {days >= 7 && <p>Durée : <strong>{describeDuration(days)}</strong></p>}
          {conflicts.length > 0 && (
            <div className={NOTICE_STYLE}>
              <p className="font-bold">Ces dates chevauchent une période indisponible :</p>
              <ul className="mt-1 list-disc pl-5">
                {conflicts.map((period, index) => <li key={index}>Du {formatDate(period.start)} au {formatDate(period.end)} : {period.label}</li>)}
              </ul>
              <p className="mt-2">Vous pouvez tout de même envoyer votre candidature. Nous chercherons ensemble une autre période si besoin.</p>
            </div>
          )}
        </div>
        <TextInput
          name="cv" label="CV (facultatif)" type="file" accept=".pdf,.doc,.docx" errors={errors}
          help="PDF, DOC ou DOCX, 5 Mo au maximum. Vous pouvez aussi nous l'envoyer plus tard par courriel."
        />
        <div>
          <label className="flex gap-3">
            <input type="checkbox" {...describeError("consent", errors)} className="mt-0.5 size-5 shrink-0 accent-bark" />
            <span>
              J&apos;accepte que mes données personnelles soient conservées par la Ferme Les Biolles dans le cadre de ma candidature,
              conformément à la Loi fédérale sur la protection des données (LPD). Ces données ne seront pas transmises à des tiers.
            </span>
          </label>
          <ErrorText name="consent" errors={errors} />
        </div>
      </Step>

      {message && <p role="alert" className="mt-6 rounded-md border border-red-800 bg-red-50 p-3 text-red-900">{message}</p>}
      <div className="mt-8 flex flex-wrap-reverse justify-between gap-3">
        {step > 0 && (
          <button type="button" disabled={isPending} onClick={() => goTo(step - 1)} className="pressable min-h-12 rounded-md border border-bark px-6 py-2.5 text-bark hover:bg-bark hover:text-white disabled:opacity-60">
            Retour
          </button>
        )}
        <button type="submit" disabled={isPending} className="pressable ml-auto min-h-12 rounded-md bg-bark px-6 py-2.5 text-lg text-white hover:bg-bark-dark disabled:opacity-60">
          {isPending ? "Envoi…" : isLast ? "Envoyer ma candidature" : "Continuer"}
        </button>
      </div>
    </form>
  );
}
