import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { isSameHash, signUnsubscribe } from "../auth/tokens.ts";
import type { Queryable } from "../booking/calendar.ts";

/**
 * Find or create the account of a verified address. A new account is not subscribed.
 *
 * Args :
 * pool (Pool): database pool.
 * email (string): address proved by a code.
 * now (Date): current instant.
 *
 * Return :
 * The customer's identifier (Promise<number>)
 */
export async function ensureCustomer(pool: Pool, email: string, now: Date = new Date()): Promise<number> {
  const [user] = await pool.query<ResultSetHeader>(
    "INSERT INTO users (email, created_at) VALUES (?, ?) ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)", [email, now],
  );
  return user.insertId;
}

/**
 * Tell whether a customer receives the newsletter.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * userId (number): customer to check.
 *
 * Return :
 * True when subscribed (Promise<boolean>)
 */
export async function isSubscribed(db: Queryable, userId: number): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT newsletter_opt_in_at FROM users WHERE id = ?", [userId]);
  return Boolean(rows[0]?.newsletter_opt_in_at);
}

/**
 * Turn the newsletter on or off for a customer. Safe to repeat.
 *
 * Args :
 * pool (Pool): database pool.
 * userId (number): customer to change.
 * isOn (boolean): true to subscribe.
 * now (Date): current instant.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function setSubscription(pool: Pool, userId: number, isOn: boolean, now: Date = new Date()): Promise<void> {
  // The first consent date is the proof of the subscription, so a repeated click keeps it
  await pool.query("UPDATE users SET newsletter_opt_in_at = IF(?, COALESCE(newsletter_opt_in_at, ?), NULL) WHERE id = ?", [
    isOn, now, userId,
  ]);
}

/**
 * Count the subscribers.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 *
 * Return :
 * The number of subscribers (Promise<number>)
 */
export async function countSubscribers(db: Queryable): Promise<number> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT COUNT(*) AS total FROM users WHERE newsletter_opt_in_at IS NOT NULL");
  return rows[0].total;
}

/**
 * Write the signed parameters of an unsubscribe link.
 *
 * Args :
 * userId (number): subscriber.
 *
 * Return :
 * The query without its question mark (string)
 */
export function unsubscribeQuery(userId: number): string {
  return new URLSearchParams({ u: String(userId), s: signUnsubscribe(userId) }).toString();
}

/**
 * Read the signed parameters of an unsubscribe link.
 *
 * Args :
 * user (unknown): identifier from the link.
 * signature (unknown): signature from the link.
 *
 * Return :
 * The subscriber, or null when the link is wrong (number | null)
 */
export function readUnsubscribeLink(user: unknown, signature: unknown): number | null {
  if (typeof user !== "string" || typeof signature !== "string") return null;
  if (!/^[1-9]\d{0,9}$/.test(user) || !/^[0-9a-f]{64}$/.test(signature)) return null;
  return isSameHash(signature, signUnsubscribe(Number(user))) ? Number(user) : null;
}
