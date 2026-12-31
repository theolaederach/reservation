"use server";

import { AdminError, readLimitedCount, readLimitedText } from "@/lib/admin/forms";
import type { ActionResult } from "@/lib/admin/forms";
import { preparePhoto } from "@/lib/admin/images";
import { addGalleryPhoto, removeGalleryPhoto, saveInvitationTexts, updateGalleryPhoto } from "@/lib/admin/invitations";
import type { PhotoDetails } from "@/lib/admin/invitations";
import { runAction } from "@/lib/admin/run-action";
import { getPool } from "@/lib/db/pool";
import { INVITATION_TEXT_FIELDS } from "@/lib/invitations/texts";
import type { InvitationTexts } from "@/lib/invitations/texts";

/**
 * Read the description, the place and the linked choices of a photo.
 *
 * Args :
 * form (FormData): submitted form.
 *
 * Return :
 * The details (PhotoDetails)
 */
function readDetails(form: FormData): PhotoDetails {
  return {
    alt: readLimitedText(form, "alt", "Description", 120),
    position: readLimitedCount(form, "position", "Position", [0, 999]),
    optionIds: form.getAll("option").map(Number),
  };
}

/**
 * Save every text of the invitations.
 *
 * Args :
 * form (FormData): one field per text.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveTexts(form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const texts = Object.fromEntries(
      INVITATION_TEXT_FIELDS.map(([code, { label, maxLength }]) => [code, readLimitedText(form, code, label, maxLength)]),
    ) as InvitationTexts;
    await saveInvitationTexts(getPool(), texts);
    return "Textes enregistrés. Les prochains cartons et courriels les utilisent.";
  });
}

/**
 * Add a photo to the gallery.
 *
 * Args :
 * form (FormData): uploaded file and its details.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function uploadGalleryPhoto(form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const file: FormDataEntryValue | null = form.get("photo");
    if (!(file instanceof File) || file.size === 0) throw new AdminError("Choisissez une photo.");
    const details: PhotoDetails = readDetails(form);
    await addGalleryPhoto(getPool(), await preparePhoto(new Uint8Array(await file.arrayBuffer())), details);
    return "Photo ajoutée.";
  });
}

/**
 * Save the details of a photo.
 *
 * Args :
 * id (number): photo of the gallery.
 * form (FormData): new details.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function saveGalleryPhoto(id: number, form: FormData): Promise<ActionResult> {
  return runAction(async () => {
    await updateGalleryPhoto(getPool(), Number(id), readDetails(form));
    return "Photo enregistrée.";
  });
}

/**
 * Remove a photo from the gallery.
 *
 * Args :
 * id (number): photo of the gallery.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function deleteGalleryPhoto(id: number): Promise<ActionResult> {
  return runAction(async () => {
    await removeGalleryPhoto(getPool(), Number(id));
    return "Photo retirée.";
  });
}
