import type { Pool, RowDataPacket } from "mysql2/promise";
import type { Queryable } from "../booking/calendar.ts";
import { createToken, hashToken } from "./tokens.ts";

export const SESSION_DAYS = 30;

export type Customer = {
  id: number;
  email: string;
  name: string | null;
  phone: string | null;
};

/**
 * Open a customer session.
 *
 * Args :
 * pool (Pool): database pool.
 * userId (number): customer who proved their identity.
 * now (Date): current instant.
 *
 * Return :
 * The secret token to store in a cookie (Promise<string>)
 */
export async function createCustomerSession(pool: Pool, userId: number, now: Date = new Date()): Promise<string> {
  const token: string = createToken();
  await pool.query(
    "INSERT INTO sessions (token_hash, role, user_id, expires_at, created_at) VALUES (?, 'customer', ?, ?, ?)",
    [hashToken(token), userId, new Date(now.getTime() + SESSION_DAYS * 86_400_000), now],
  );
  return token;
}

/**
 * Find the customer who owns a session.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * token (string): token from the cookie.
 * now (Date): current instant.
 *
 * Return :
 * The customer, or null when the session is unknown or expired (Promise<Customer | null>)
 */
export async function getSessionCustomer(
  db: Queryable,
  token: string,
  now: Date = new Date(),
): Promise<Customer | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT u.id, u.email, u.name, u.phone FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.role = 'customer' AND s.expires_at > ?`,
    [hashToken(token), now],
  );
  const row: RowDataPacket | undefined = rows[0];
  return row ? { id: row.id, email: row.email, name: row.name, phone: row.phone } : null;
}

/**
 * Close a session.
 *
 * Args :
 * pool (Pool): database pool.
 * token (string): token from the cookie.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function deleteSession(pool: Pool, token: string): Promise<void> {
  await pool.query("DELETE FROM sessions WHERE token_hash = ?", [hashToken(token)]);
}
