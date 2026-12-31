import type { RowDataPacket } from "mysql2/promise";
import type { Queryable } from "../booking/calendar.ts";
import type { InvitationPhoto } from "./content.ts";
import { INVITATION_TEXT_FIELDS } from "./texts.ts";
import type { InvitationTexts } from "./texts.ts";

/**
 * Read the texts of the invitations.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 *
 * Return :
 * Every text by code (Promise<InvitationTexts>)
 */
export async function getInvitationTexts(db: Queryable): Promise<InvitationTexts> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT code, value FROM invitation_texts");
  const values: Map<string, string> = new Map(rows.map((row) => [row.code, row.value]));
  return Object.fromEntries(INVITATION_TEXT_FIELDS.map(([code]) => {
    const value: string | undefined = values.get(code);
    if (value === undefined) throw new Error(`The invitation text ${code} is missing`);
    return [code, value];
  })) as InvitationTexts;
}

/**
 * List the gallery for a reservation, the photos of its programme first.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * reservationId (number): reservation of the party.
 *
 * Return :
 * The photos (Promise<InvitationPhoto[]>)
 */
export async function listInvitationPhotos(db: Queryable, reservationId: number): Promise<InvitationPhoto[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT id, photo_id, alt FROM invitation_photos ORDER BY position, id");
  const [links] = await db.query<RowDataPacket[]>(
    `SELECT l.invitation_photo_id, l.option_id FROM invitation_photo_options l
     JOIN reservation_options ro ON ro.option_id = l.option_id WHERE ro.reservation_id = ? ORDER BY l.option_id`,
    [reservationId],
  );
  const photos: InvitationPhoto[] = rows.map((row) => ({
    id: row.id, url: `/photos/${row.photo_id}`, alt: row.alt,
    optionIds: links.filter((link) => link.invitation_photo_id === row.id).map((link) => link.option_id),
  }));
  return [...photos.filter((photo) => photo.optionIds.length > 0), ...photos.filter((photo) => photo.optionIds.length === 0)];
}
