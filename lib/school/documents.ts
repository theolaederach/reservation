import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { AdminError } from "../admin/forms.ts";
import { preparePhoto } from "../admin/images.ts";
import type { Queryable } from "../booking/calendar.ts";

/** The sheet sent before the visit, the one sent after it, or a signed copy added by the farm. */
export type DocumentKind = "preparation" | "statement" | "signed";
export type SheetKind = Exclude<DocumentKind, "signed">;

export type SchoolDocument = { id: number; kind: DocumentKind; createdAt: Date; isReplaced: boolean };
export type DocumentFile = { kind: DocumentKind; mime: string; data: Buffer };

export const MAX_DOCUMENT_BYTES = 10_000_000;

/**
 * List the sheets of a reservation, latest first.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * reservationId (number): reservation to read.
 *
 * Return :
 * The documents without their content (Promise<SchoolDocument[]>)
 */
export async function listDocuments(db: Queryable, reservationId: number): Promise<SchoolDocument[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT id, kind, created_at, replaced_at IS NOT NULL AS is_replaced FROM school_documents WHERE reservation_id = ? ORDER BY id DESC",
    [reservationId],
  );
  return rows.map((row) => ({
    id: row.id, kind: row.kind, isReplaced: Boolean(row.is_replaced),
    // The driver returns UTC text because dateStrings is enabled
    createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`),
  }));
}

/**
 * Read one document of a reservation.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * publicId (string): public identifier of the reservation that owns it.
 * id (number): document to read.
 *
 * Return :
 * The file, or null when this reservation has no such document (Promise<DocumentFile | null>)
 */
export async function getDocument(db: Queryable, publicId: string, id: number): Promise<DocumentFile | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT d.kind, d.mime, d.data FROM school_documents d JOIN reservations r ON r.id = d.reservation_id
     WHERE d.id = ? AND r.public_id = ?`,
    [id, publicId],
  );
  return rows[0] ? { kind: rows[0].kind, mime: rows[0].mime, data: rows[0].data } : null;
}

/**
 * Keep a copy of a sheet and deliver it. A sheet that could not leave is not kept, so a new attempt never leaves duplicates.
 *
 * Args :
 * pool (Pool): database pool.
 * reservationId (number): reservation of the sheet.
 * kind (SheetKind): which sheet.
 * pdf (Buffer): content of the sheet.
 * deliver (function): sends the sheet.
 * now (Date): current instant.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function archiveAndDeliver(
  pool: Pool, reservationId: number, kind: SheetKind, pdf: Buffer, deliver: () => Promise<void>, now: Date,
): Promise<void> {
  // The copy goes first: nothing leaves when it cannot be kept
  const [inserted] = await pool.query<ResultSetHeader>(
    "INSERT INTO school_documents (reservation_id, kind, mime, data, created_at) VALUES (?, ?, 'application/pdf', ?, ?)",
    [reservationId, kind, pdf, now],
  );
  try {
    await deliver();
  } catch (error) {
    await pool.query("DELETE FROM school_documents WHERE id = ?", [inserted.insertId]);
    throw error;
  }
  await pool.query(
    "UPDATE school_documents SET replaced_at = ? WHERE reservation_id = ? AND kind = ? AND id < ? AND replaced_at IS NULL",
    [now, reservationId, kind, inserted.insertId],
  );
}

/**
 * Check a signed sheet: a PDF stays as it is, a photo is shrunk and loses its hidden details.
 *
 * Args :
 * file (Uint8Array): content of the uploaded file.
 *
 * Return :
 * The content to keep and its type, an AdminError explains a refusal (Promise<{ mime: string; data: Buffer }>)
 */
export async function prepareSignedFile(file: Uint8Array): Promise<{ mime: string; data: Buffer }> {
  if (file.byteLength === 0) throw new AdminError("Choisissez un fichier.");
  if (file.byteLength > MAX_DOCUMENT_BYTES) throw new AdminError("Le fichier dépasse 10 Mo.");
  const data: Buffer = Buffer.from(file);
  if (data.subarray(0, 5).toString("latin1") === "%PDF-") return { mime: "application/pdf", data };
  try {
    return { mime: "image/jpeg", data: await preparePhoto(data, "jpeg") };
  } catch {
    throw new AdminError("Ce fichier n'est pas lisible. Utilisez un PDF, ou une photo JPEG, PNG ou WebP.");
  }
}

/**
 * Keep a signed sheet.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the reservation.
 * file (object): content and type given by prepareSignedFile.
 * now (Date): current instant.
 *
 * Return :
 * Nothing, a reservation without an accepted support throws an AdminError (Promise<void>)
 */
export async function addSignedDocument(
  pool: Pool, publicId: string, { mime, data }: { mime: string; data: Buffer }, now: Date = new Date(),
): Promise<void> {
  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO school_documents (reservation_id, kind, mime, data, created_at)
     SELECT r.id, 'signed', ?, ?, ? FROM reservations r JOIN school_supports s ON s.reservation_id = r.id AND s.status = 'accepted'
     WHERE r.public_id = ?`,
    [mime, data, now, publicId],
  );
  if (result.affectedRows === 0) throw new AdminError("Cette réservation n'a pas de soutien accepté.");
}

/**
 * Delete a signed sheet added by mistake. The sheets sent by the site always stay.
 *
 * Args :
 * pool (Pool): database pool.
 * publicId (string): public identifier of the reservation.
 * id (number): document to delete.
 *
 * Return :
 * Nothing, an unknown document throws an AdminError (Promise<void>)
 */
export async function removeSignedDocument(pool: Pool, publicId: string, id: number): Promise<void> {
  const [result] = await pool.query<ResultSetHeader>(
    `DELETE d FROM school_documents d JOIN reservations r ON r.id = d.reservation_id
     WHERE d.id = ? AND r.public_id = ? AND d.kind = 'signed'`,
    [id, publicId],
  );
  if (result.affectedRows === 0) throw new AdminError("Ce document n'existe plus. Rechargez la page.");
}
