import { randomUUID } from "node:crypto";
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { AdminError } from "../admin/forms.ts";
import type { Queryable } from "../booking/calendar.ts";
import { withTransaction } from "../db/pool.ts";

export const MAX_ATTEMPTS = 3;

export type NewsletterContent = {
  subject: string;
  body: string;
  buttonLabel: string | null;
  buttonUrl: string | null;
};

export type Newsletter = NewsletterContent & {
  id: number;
  photoId: string | null;
  isDraft: boolean;
  total: number;
  sent: number;
  pending: number;
};

/**
 * Check the button of a newsletter: both fields or none.
 *
 * Args :
 * label (string): text of the button.
 * url (string): address opened by the button.
 *
 * Return :
 * The values to store, an unusable button throws an AdminError (object)
 */
export function validateButton(label: string, url: string): Pick<NewsletterContent, "buttonLabel" | "buttonUrl"> {
  if (!label && !url) return { buttonLabel: null, buttonUrl: null };
  if (!label || !url) throw new AdminError("Indiquez le texte et le lien du bouton, ou aucun des deux.");
  if (!URL.canParse(url) || new URL(url).protocol !== "https:") {
    throw new AdminError("Le lien du bouton doit être une adresse complète qui commence par https://.");
  }
  return { buttonLabel: label, buttonUrl: url };
}

/**
 * List the newsletters with the progress of their sending.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * id (number | null): newsletter to read, null for all of them.
 *
 * Return :
 * The newsletters without their photo, latest first (Promise<Newsletter[]>)
 */
export async function listNewsletters(db: Queryable, id: number | null = null): Promise<Newsletter[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT n.id, n.subject, n.body, n.button_label, n.button_url, n.photo_id, n.queued_at,
       COUNT(d.user_id) AS total, COUNT(d.sent_at) AS sent,
       COUNT(IF(d.sent_at IS NULL AND d.claimed_at IS NULL AND d.attempts < ?, 1, NULL)) AS pending
     FROM newsletters n LEFT JOIN newsletter_deliveries d ON d.newsletter_id = n.id
     WHERE ? IS NULL OR n.id = ? GROUP BY n.id ORDER BY n.id DESC`,
    [MAX_ATTEMPTS, id, id],
  );
  return rows.map((row) => ({
    id: row.id, subject: row.subject, body: row.body, buttonLabel: row.button_label, buttonUrl: row.button_url,
    photoId: row.photo_id, isDraft: row.queued_at === null, total: row.total, sent: row.sent, pending: row.pending,
  }));
}

/**
 * Read one newsletter.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * id (number): newsletter to read.
 *
 * Return :
 * The newsletter, or null when it does not exist (Promise<Newsletter | null>)
 */
export async function getNewsletter(db: Queryable, id: number): Promise<Newsletter | null> {
  return (await listNewsletters(db, id))[0] ?? null;
}

/**
 * Create a draft.
 *
 * Args :
 * pool (Pool): database pool.
 * content (NewsletterContent): checked texts.
 * now (Date): current instant.
 *
 * Return :
 * The identifier of the newsletter (Promise<number>)
 */
export async function createNewsletter(pool: Pool, content: NewsletterContent, now: Date = new Date()): Promise<number> {
  const [inserted] = await pool.query<ResultSetHeader>(
    "INSERT INTO newsletters (subject, body, button_label, button_url, created_at) VALUES (?, ?, ?, ?, ?)",
    [content.subject, content.body, content.buttonLabel, content.buttonUrl, now],
  );
  return inserted.insertId;
}

/**
 * Lock a draft before changing it.
 *
 * Args :
 * connection (PoolConnection): transaction connection.
 * id (number): newsletter to lock.
 *
 * Return :
 * Nothing, a newsletter already sent throws an AdminError (Promise<void>)
 */
async function lockDraft(connection: PoolConnection, id: number): Promise<void> {
  const [rows] = await connection.query<RowDataPacket[]>("SELECT queued_at FROM newsletters WHERE id = ? FOR UPDATE", [id]);
  if (!rows[0]) throw new AdminError("Cette newsletter n'existe plus.");
  if (rows[0].queued_at !== null) throw new AdminError("Cette newsletter est déjà envoyée ou en cours d'envoi.");
}

/**
 * Change the texts of a draft.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): draft to change.
 * content (NewsletterContent): checked texts.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function updateNewsletter(pool: Pool, id: number, content: NewsletterContent): Promise<void> {
  await withTransaction(pool, async (connection) => {
    await lockDraft(connection, id);
    await connection.query("UPDATE newsletters SET subject = ?, body = ?, button_label = ?, button_url = ? WHERE id = ?", [
      content.subject, content.body, content.buttonLabel, content.buttonUrl, id,
    ]);
  });
}

/**
 * Replace or remove the photo of a draft.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): draft to change.
 * image (Buffer | null): prepared JPEG image, null to remove the photo.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveNewsletterPhoto(pool: Pool, id: number, image: Buffer | null): Promise<void> {
  await withTransaction(pool, async (connection) => {
    await lockDraft(connection, id);
    // A new address for each photo lets mail apps keep it forever
    await connection.query("UPDATE newsletters SET photo_id = ?, photo = ? WHERE id = ?", [image && randomUUID(), image, id]);
  });
}

/**
 * Read the photo of a newsletter.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * photoId (string): identifier of the photo.
 *
 * Return :
 * The JPEG image, or null when it does not exist (Promise<Buffer | null>)
 */
export async function getNewsletterPhoto(db: Queryable, photoId: string): Promise<Buffer | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT photo FROM newsletters WHERE photo_id = ?", [photoId]);
  return rows[0]?.photo ?? null;
}

/**
 * Delete a draft.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): draft to delete.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function deleteNewsletter(pool: Pool, id: number): Promise<void> {
  await withTransaction(pool, async (connection) => {
    await lockDraft(connection, id);
    await connection.query("DELETE FROM newsletters WHERE id = ?", [id]);
  });
}

/**
 * Queue a draft for every current subscriber. The recurring task sends it.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): draft to send.
 * now (Date): current instant.
 *
 * Return :
 * The number of recipients (Promise<number>)
 */
export async function queueNewsletter(pool: Pool, id: number, now: Date = new Date()): Promise<number> {
  return withTransaction(pool, async (connection) => {
    await lockDraft(connection, id);
    const [queued] = await connection.query<ResultSetHeader>(
      "INSERT INTO newsletter_deliveries (newsletter_id, user_id) SELECT ?, id FROM users WHERE newsletter_opt_in_at IS NOT NULL",
      [id],
    );
    if (queued.affectedRows === 0) throw new AdminError("Personne n'est inscrit à la newsletter pour le moment.");
    await connection.query("UPDATE newsletters SET queued_at = ? WHERE id = ?", [now, id]);
    return queued.affectedRows;
  });
}

/**
 * Stop a sending. Emails that already left cannot be taken back.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): newsletter to stop.
 *
 * Return :
 * The number of subscribers who will not receive it (Promise<number>)
 */
export async function stopNewsletter(pool: Pool, id: number): Promise<number> {
  return withTransaction(pool, async (connection) => {
    await connection.query("SELECT id FROM newsletters WHERE id = ? FOR UPDATE", [id]);
    const [removed] = await connection.query<ResultSetHeader>(
      "DELETE FROM newsletter_deliveries WHERE newsletter_id = ? AND sent_at IS NULL AND claimed_at IS NULL", [id],
    );
    // Nobody received it, so it can be corrected and sent again
    await connection.query(
      `UPDATE newsletters SET queued_at = NULL
       WHERE id = ? AND NOT EXISTS (SELECT 1 FROM newsletter_deliveries WHERE newsletter_id = ?)`,
      [id, id],
    );
    return removed.affectedRows;
  });
}
