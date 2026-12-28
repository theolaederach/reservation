"use server";

import { AdminError, readAmount, readLimitedCount, readLimitedText, readText } from "@/lib/admin/forms";
import type { ActionResult } from "@/lib/admin/forms";
import { runAction } from "@/lib/admin/run-action";
import { addSession, removeSession, saveFamilyRate, saveSessionNote } from "@/lib/admin/sessions";
import { isValidDate } from "@/lib/booking/time";
import { getPool } from "@/lib/db/pool";
import { formatDate } from "@/lib/format";

const readNote = (form: FormData): string => readLimitedText(form, "note", "Remarque", 120, false);

/**
 * Give the morning of a Saturday to the shared activity.
 *
 * Args :
 * form (FormData): date and text for the customers.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function addSaturday(form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const date: string = readText(form, "date");
    await addSession(getPool(), date, readNote(form));
    return `Ajouté : ${formatDate(date)}. Les autres activités commencent dès 13h30 ce jour-là.`;
  });
}

/**
 * Change the text shown next to a Saturday.
 *
 * Args :
 * date (string): date of the session.
 * form (FormData): new text.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveSaturdayNote(date: string, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    // Arguments come from the browser, so their types prove nothing
    if (!isValidDate(String(date))) throw new AdminError("Cette date n'est pas valable.");
    await saveSessionNote(getPool(), String(date), readNote(form));
    return "Remarque enregistrée.";
  });
}

/**
 * Give a morning back to the other activities.
 *
 * Args :
 * date (string): date of the session.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function removeSaturday(date: string): Promise<ActionResult> {
  return runAction(async () => {
    await removeSession(getPool(), String(date));
    return "Samedi retiré.";
  });
}

/**
 * Save the prices and limits of the shared activity.
 *
 * Args :
 * id (number): activity to change.
 * form (FormData): prices and limits.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveFamilyPrices(id: number, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await saveFamilyRate(getPool(), Number(id), {
      childCents: readAmount(form, "child"), thirdChildCents: readAmount(form, "thirdChild"),
      nextChildCents: readAmount(form, "nextChild"), adultCents: readAmount(form, "adult"),
      freeAdults: readLimitedCount(form, "freeAdults", "Adultes gratuits", [0, 99]),
      maxPayers: readLimitedCount(form, "maxPayers", "Payants au maximum", [1, 99]),
      capacity: readLimitedCount(form, "capacity", "Places par samedi", [1, 999]),
    });
    return "Tarifs enregistrés. Les réservations existantes gardent leur prix.";
  });
}
