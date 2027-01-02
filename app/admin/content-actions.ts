"use server";

import { redirect } from "next/navigation";
import {
  createActivity, deleteActivity, MAX_DETAILS_LENGTH, saveAdultRule, saveAges, saveGroupRules, saveOptionDetails, saveOptionPhoto, saveOptions, savePhoto, saveProgrammes, saveRates, setActivityVisibility, updateActivityTexts,
} from "@/lib/admin/activities";
import type { ActivityTexts } from "@/lib/admin/activities";
import { AdminError, readLimitedCount, readLimitedText, readRates, readText, readWeek } from "@/lib/admin/forms";
import type { ActionResult } from "@/lib/admin/forms";
import { preparePhoto } from "@/lib/admin/images";
import { runAction } from "@/lib/admin/run-action";
import { saveAdultsInfo, saveCancellationTemplate, saveDelays, saveInvoiceAccount, saveWeek } from "@/lib/admin/settings";
import { MAX_REQUIRED_OPTIONS } from "@/lib/booking/programmes";
import type { Formula } from "@/lib/booking/programmes";
import { AGE_CODES } from "@/lib/booking/pricing";
import type { AgeCode } from "@/lib/booking/pricing";
import { formatDuration } from "@/lib/format";
import { getPool } from "@/lib/db/pool";

/**
 * Read the texts and address of an activity.
 *
 * Args :
 * form (FormData): submitted form.
 *
 * Return :
 * The texts (ActivityTexts)
 */
function readTexts(form: FormData): ActivityTexts {
  return {
    title: readLimitedText(form, "title", "Titre", 120),
    slug: readLimitedText(form, "slug", "Adresse", 60),
    summary: readLimitedText(form, "summary", "Résumé", 300),
    description: readLimitedText(form, "description", "Description", 5000),
    priceNote: readLimitedText(form, "priceNote", "Note sous les tarifs", 300, false),
  };
}

/**
 * Create a hidden activity, then open its page in the panel.
 *
 * Args :
 * form (FormData): texts and address.
 *
 * Return :
 * The reason of a refusal (Promise<ActionResult>)
 */
export async function addActivity(form: FormData): Promise<ActionResult> {
  let id: number = 0;
  const result: ActionResult = await runAction(async () => {
    id = await createActivity(getPool(), readTexts(form));
    return "Page créée.";
  });
  if (result.isOk) redirect(`/admin/activites/${id}`);
  return result;
}

/**
 * Save the texts, address and place of an activity.
 *
 * Args :
 * id (number): activity to change.
 * form (FormData): new values.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveActivityTexts(id: number, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const position: number = readLimitedCount(form, "position", "Position", [0, 999]);
    await updateActivityTexts(getPool(), Number(id), readTexts(form), position);
    return "Textes enregistrés.";
  });
}

/**
 * Publish or hide an activity.
 *
 * Args :
 * id (number): activity to change.
 * isActive (boolean): true to publish it.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function changeVisibility(id: number, isActive: boolean): Promise<ActionResult> {
  return runAction(async () => {
    await setActivityVisibility(getPool(), Number(id), isActive === true);
    return isActive === true ? "La page est en ligne." : "La page est masquée. Les réservations existantes restent valables.";
  });
}

/**
 * Delete an activity that was never booked.
 *
 * Args :
 * id (number): activity to delete.
 *
 * Return :
 * The reason of a refusal (Promise<ActionResult>)
 */
export async function removeActivity(id: number): Promise<ActionResult> {
  const result: ActionResult = await runAction(async () => {
    await deleteActivity(getPool(), Number(id));
    return "Page supprimée.";
  });
  if (result.isOk) redirect("/admin/activites");
  return result;
}

/**
 * Read and prepare the photo of a form.
 *
 * Args :
 * form (FormData): submitted form.
 *
 * Return :
 * The WebP image, a missing or unreadable file throws an AdminError (Promise<Buffer>)
 */
async function readPhoto(form: FormData): Promise<Buffer> {
  const file: FormDataEntryValue | null = form.get("photo");
  if (!(file instanceof File) || file.size === 0) throw new AdminError("Choisissez une photo.");
  return preparePhoto(new Uint8Array(await file.arrayBuffer()));
}

/**
 * Replace the photo of an activity.
 *
 * Args :
 * id (number): activity to change.
 * form (FormData): uploaded file.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function uploadPhoto(id: number, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await savePhoto(getPool(), Number(id), await readPhoto(form));
    return "Photo enregistrée.";
  });
}

/**
 * Remove the photo of an activity.
 *
 * Args :
 * id (number): activity to change.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function removePhoto(id: number): Promise<ActionResult> {
  return runAction(async () => {
    await savePhoto(getPool(), Number(id), null);
    return "Photo retirée.";
  });
}

/**
 * Save the prices and durations of an activity.
 *
 * Args :
 * id (number): activity to change.
 * form (FormData): lines of the rate editor.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveActivityRates(id: number, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const isPackage: boolean = form.has("isPackage");
    await saveRates(getPool(), Number(id), isPackage, readRates(form, isPackage));
    return "Tarifs enregistrés. Les réservations existantes gardent leur prix.";
  });
}

/**
 * Save the programme choices of an activity.
 *
 * Args :
 * id (number): activity to change.
 * form (FormData): one choice per line.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveActivityOptions(id: number, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const labels: string[] = readText(form, "options").split(/\r\n?|\n/).map((label) => label.trim()).filter(Boolean);
    await saveOptions(getPool(), Number(id), labels);
    return "Programme enregistré.";
  });
}

/**
 * Save the text that explains a programme choice.
 *
 * Args :
 * id (number): activity of the choice.
 * optionId (number): choice to change.
 * form (FormData): text, empty for none.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveOptionText(id: number, optionId: number, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const details: string = readLimitedText(form, "details", "Description", MAX_DETAILS_LENGTH, false);
    await saveOptionDetails(getPool(), Number(id), Number(optionId), details);
    return details ? "Texte enregistré." : "Texte retiré : ce choix n'a plus de bouton information.";
  });
}

/**
 * Replace the photo of a programme choice.
 *
 * Args :
 * id (number): activity of the choice.
 * optionId (number): choice to change.
 * form (FormData): uploaded file.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function uploadOptionPhoto(id: number, optionId: number, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await saveOptionPhoto(getPool(), Number(id), Number(optionId), await readPhoto(form));
    return "Photo enregistrée.";
  });
}

/**
 * Remove the photo of a programme choice.
 *
 * Args :
 * id (number): activity of the choice.
 * optionId (number): choice to change.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function removeOptionPhoto(id: number, optionId: number): Promise<ActionResult> {
  return runAction(async () => {
    await saveOptionPhoto(getPool(), Number(id), Number(optionId), null);
    return "Photo retirée.";
  });
}

/**
 * Save the programmes allowed in each duration of an activity.
 *
 * Args :
 * id (number): activity to change.
 * durations (number[]): durations shown in the form.
 * form (FormData): grid, text and gift of each duration, the long choices and the choices of the evening.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveActivityProgrammes(id: number, durations: number[], form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    // The identifier of each choice follows the prefix of its box
    const readTicked = (prefix: string): number[] =>
      [...form.keys()].filter((name) => name.startsWith(prefix)).map((name) => Number(name.slice(prefix.length)));
    const doubleIds: number[] = readTicked("double-");
    const formulas: Formula[] = durations.map((duration) => ({
      durationMinutes: duration,
      requiredOptions: readText(form, `required-${duration}`)
        ? readLimitedCount(form, `required-${duration}`, `Activités par programme, ${formatDuration(duration)}`, [1, MAX_REQUIRED_OPTIONS])
        : null,
      info: readLimitedText(form, `info-${duration}`, `Ce que la formule comprend, ${formatDuration(duration)}`, 300, false) || null,
      offersGift: form.has(`gift-${duration}`),
      pairs: form.getAll(`pair-${duration}`).map((value): [number, number] => {
        const [first, second] = String(value).split("-").map(Number);
        return [first, second];
      }),
      doubleIds,
    }));
    await saveProgrammes(getPool(), Number(id), formulas, readTicked("closing-"));
    return "Combinaisons enregistrées. Les réservations existantes gardent leur programme.";
  });
}

/**
 * Save the age bands that can book an activity and the advised minimum age.
 *
 * Args :
 * id (number): activity to change.
 * form (FormData): one ticked box per accepted age band, and the advised age.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveActivityAges(id: number, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const excludedAges: AgeCode[] = AGE_CODES.filter((code) => !form.has(`age-${code}`));
    const advisedAge: number | null = readText(form, "advisedAge")
      ? readLimitedCount(form, "advisedAge", "Âge conseillé", [1, 99])
      : null;
    await saveAges(getPool(), Number(id), excludedAges, advisedAge);
    return "Âges enregistrés. Les réservations existantes restent valables.";
  });
}

/**
 * Save the adults required by an activity and the note about the group.
 *
 * Args :
 * id (number): activity to change.
 * form (FormData): children per adult, children held by the farm and note.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveActivityAdults(id: number, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await saveAdultRule(getPool(), Number(id), {
      childrenPerAdult: readText(form, "childrenPerAdult") ? readLimitedCount(form, "childrenPerAdult", "Enfants par adulte", [1, 99]) : null,
      guidedChildren: readLimitedCount(form, "guidedChildren", "Enfants pris en charge par la ferme", [0, 99]),
    }, readLimitedText(form, "groupNote", "Information sur le groupe", 500, false));
    return "Règle enregistrée. Les réservations existantes restent valables.";
  });
}

/**
 * Save the notice and the number of adults asked to schools or childcare groups.
 *
 * Args :
 * id (number): activity to change.
 * form (FormData): days of notice and children per adult.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveActivityGroupRules(id: number, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const noticeDays: number = readLimitedCount(form, "noticeDays", "Délai pour réserver", [0, 60]);
    const childrenPerAdult: number | null = readText(form, "childrenPerAdult")
      ? readLimitedCount(form, "childrenPerAdult", "Enfants par accompagnant", [1, 99])
      : null;
    await saveGroupRules(getPool(), Number(id), noticeDays * 24, childrenPerAdult);
    return "Règles enregistrées.";
  });
}

/**
 * Save the account shown on the invoices.
 *
 * Args :
 * form (FormData): IBAN and account holder.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveInvoiceSettings(form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await saveInvoiceAccount(getPool(), {
      iban: readLimitedText(form, "iban", "IBAN", 40), creditor: readLimitedText(form, "creditor", "Titulaire du compte", 70),
    });
    return "Compte enregistré. Les factures déjà envoyées gardent l'ancien.";
  });
}

/**
 * Save the own hours of an activity, or make it follow the farm.
 *
 * Args :
 * id (number): activity to change.
 * form (FormData): choice and hours.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveActivityHours(id: number, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const hasOwnHours: boolean = form.has("hasOwnHours");
    await saveWeek(getPool(), Number(id), hasOwnHours ? readWeek(form) : null);
    return hasOwnHours ? "Horaires de l'activité enregistrés." : "L'activité suit les horaires habituels de la ferme.";
  });
}

/**
 * Save the usual hours of the farm.
 *
 * Args :
 * form (FormData): hours of the week.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveFarmHours(form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await saveWeek(getPool(), null, readWeek(form));
    return "Horaires enregistrés. Les réservations existantes restent valables.";
  });
}

/**
 * Save the booking delays.
 *
 * Args :
 * form (FormData): new delays.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveBookingDelays(form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await saveDelays(getPool(), {
      minNoticeHours: readLimitedCount(form, "minNoticeHours", "Délai pour réserver", [0, 720]),
      moveNoticeHours: readLimitedCount(form, "moveNoticeHours", "Délai pour déplacer", [1, 720]),
      bufferMinutes: readLimitedCount(form, "bufferMinutes", "Marge entre deux réservations", [0, 240]),
      holdMinutes: readLimitedCount(form, "holdMinutes", "Blocage du créneau", [5, 60]),
    });
    return "Délais enregistrés.";
  });
}

/**
 * Save the explanation about adults.
 *
 * Args :
 * form (FormData): new text.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveAdultsText(form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await saveAdultsInfo(getPool(), readLimitedText(form, "adultsInfo", "Texte", 1000));
    return "Texte enregistré.";
  });
}

/**
 * Save the email prepared when the farm cancels a period.
 *
 * Args :
 * form (FormData): subject and text.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveCancellationText(form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await saveCancellationTemplate(getPool(), {
      subject: readLimitedText(form, "subject", "Objet", 150), body: readLimitedText(form, "body", "Message", 3000),
    });
    return "Modèle enregistré.";
  });
}
