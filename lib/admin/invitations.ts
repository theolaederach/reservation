import { randomUUID } from "node:crypto";
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { Queryable } from "../booking/calendar.ts";
import { withTransaction } from "../db/pool.ts";
import { PHOTOS_PER_CARD } from "../invitations/limits.ts";
import { INVITATION_TEXT_FIELDS } from "../invitations/texts.ts";
import type { InvitationTexts } from "../invitations/texts.ts";
import { AdminError } from "./forms.ts";

const MAX_PHOTOS = 40;
const MAX_BACK_ACTIVITIES = 3;

export type PhotoDetails = { alt: string; position: number; optionIds: number[] };
export type GalleryPhoto = PhotoDetails & { id: number; url: string };
export type LinkableOption = { id: number; label: string };

/**
 * Change the texts of the invitations.
 *
 * Args :
 * pool (Pool): database pool.
 * texts (InvitationTexts): every text, already checked for its length.
 *
 * Return :
 * Nothing, a text without its variables throws an AdminError (Promise<void>)
 */
export async function saveInvitationTexts(pool: Pool, texts: InvitationTexts): Promise<void> {
  for (const [code, { label, variables = [] }] of INVITATION_TEXT_FIELDS) {
    const missing: string | undefined = variables.find((name) => !texts[code].includes(name));
    if (missing) throw new AdminError(`Le champ « ${label} » doit contenir ${missing}.`);
  }
  const activities: string[] = texts.back_activities.split("\n").map((line) => line.trim()).filter(Boolean);
  if (activities.length > MAX_BACK_ACTIVITIES) throw new AdminError(`Le dos du carton montre ${MAX_BACK_ACTIVITIES} activités au maximum.`);
  const values: InvitationTexts = { ...texts, back_activities: activities.join("\n") };
  await pool.query("INSERT INTO invitation_texts (code, value) VALUES ? ON DUPLICATE KEY UPDATE value = VALUES(value)", [
    INVITATION_TEXT_FIELDS.map(([code]) => [code, values[code]]),
  ]);
}

/**
 * List the choices that a photo can illustrate.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 *
 * Return :
 * The active choices of the activities with invitations (Promise<LinkableOption[]>)
 */
export async function listLinkableOptions(db: Queryable): Promise<LinkableOption[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT o.id, o.label FROM activity_options o JOIN activities a ON a.id = o.activity_id
     WHERE a.offers_invitations AND o.is_active ORDER BY a.position, o.position, o.id`,
  );
  return rows.map((row) => ({ id: row.id, label: row.label }));
}

/**
 * List the photos of the gallery, in the order of the farm.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 *
 * Return :
 * The photos with their linked choices (Promise<GalleryPhoto[]>)
 */
export async function listGallery(db: Queryable): Promise<GalleryPhoto[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT id, photo_id, alt, position FROM invitation_photos ORDER BY position, id");
  const [links] = await db.query<RowDataPacket[]>("SELECT invitation_photo_id, option_id FROM invitation_photo_options ORDER BY option_id");
  return rows.map((row) => ({
    id: row.id, url: `/photos/${row.photo_id}`, alt: row.alt, position: row.position,
    optionIds: links.filter((link) => link.invitation_photo_id === row.id).map((link) => link.option_id),
  }));
}

/**
 * Replace the choices linked to a photo.
 *
 * Args :
 * connection (PoolConnection): connection with an open transaction.
 * id (number): photo of the gallery.
 * optionIds (number[]): choices to link.
 *
 * Return :
 * Nothing, an unknown choice throws an AdminError (Promise<void>)
 */
async function linkOptions(connection: PoolConnection, id: number, optionIds: number[]): Promise<void> {
  const known: number[] = (await listLinkableOptions(connection)).map((option) => option.id);
  const wanted: number[] = [...new Set(optionIds)];
  if (!wanted.every((optionId) => known.includes(optionId))) throw new AdminError("Le programme a changé entre-temps. Rechargez la page.");
  await connection.query("DELETE FROM invitation_photo_options WHERE invitation_photo_id = ?", [id]);
  if (wanted.length === 0) return;
  await connection.query("INSERT INTO invitation_photo_options (invitation_photo_id, option_id) VALUES ?", [
    wanted.map((optionId) => [id, optionId]),
  ]);
}

/**
 * Add a photo to the gallery.
 *
 * Args :
 * pool (Pool): database pool.
 * image (Buffer): prepared WebP image.
 * details (PhotoDetails): description, place and linked choices.
 *
 * Return :
 * The identifier of the photo in the gallery (Promise<number>)
 */
export async function addGalleryPhoto(pool: Pool, image: Buffer, { alt, position, optionIds }: PhotoDetails): Promise<number> {
  return withTransaction(pool, async (connection) => {
    // One lock for the whole gallery, so two changes at once cannot pass its limits
    await connection.query("SELECT id FROM settings WHERE id = 1 FOR UPDATE");
    const [counts] = await connection.query<RowDataPacket[]>("SELECT COUNT(*) AS total FROM invitation_photos");
    if (counts[0].total >= MAX_PHOTOS) throw new AdminError(`La galerie accepte ${MAX_PHOTOS} photos au maximum.`);
    const photoId: string = randomUUID();
    await connection.query("INSERT INTO photos (id, data) VALUES (?, ?)", [photoId, image]);
    const [result] = await connection.query<ResultSetHeader>(
      "INSERT INTO invitation_photos (photo_id, alt, position) VALUES (?, ?, ?)", [photoId, alt, position],
    );
    await linkOptions(connection, result.insertId, optionIds);
    return result.insertId;
  });
}

/**
 * Change the description, the place and the linked choices of a photo.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): photo of the gallery.
 * details (PhotoDetails): new values.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function updateGalleryPhoto(pool: Pool, id: number, { alt, position, optionIds }: PhotoDetails): Promise<void> {
  await withTransaction(pool, async (connection) => {
    const [rows] = await connection.query<RowDataPacket[]>("SELECT id FROM invitation_photos WHERE id = ? FOR UPDATE", [id]);
    if (!rows[0]) throw new AdminError("Cette photo n'existe plus. Rechargez la page.");
    await connection.query("UPDATE invitation_photos SET alt = ?, position = ? WHERE id = ?", [alt, position, id]);
    await linkOptions(connection, id, optionIds);
  });
}

/**
 * Remove a photo from the gallery. Enough photos always stay for one card.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): photo of the gallery.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function removeGalleryPhoto(pool: Pool, id: number): Promise<void> {
  await withTransaction(pool, async (connection) => {
    await connection.query("SELECT id FROM settings WHERE id = 1 FOR UPDATE");
    const [rows] = await connection.query<RowDataPacket[]>("SELECT id, photo_id FROM invitation_photos");
    const photo: RowDataPacket | undefined = rows.find((row) => row.id === id);
    if (!photo) throw new AdminError("Cette photo n'existe plus. Rechargez la page.");
    if (rows.length <= PHOTOS_PER_CARD) throw new AdminError(`La galerie garde au moins ${PHOTOS_PER_CARD} photos. Ajoutez-en une avant de retirer celle-ci.`);
    // The gallery entry and its links follow the image
    await connection.query("DELETE FROM photos WHERE id = ?", [photo.photo_id]);
  });
}
