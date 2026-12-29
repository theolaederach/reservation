import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { AdminError } from "../admin/forms.ts";
import type { Queryable } from "../booking/calendar.ts";
import { isValidEmail } from "../booking/contact.ts";
import { withTransaction } from "../db/pool.ts";
import { clearAttempts, registerAttempt } from "./login-attempts.ts";
import { hashPassword, isValidPassword, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, verifyPassword } from "./passwords.ts";
import { hashToken } from "./tokens.ts";

export type AdminAccount = {
  id: number;
  email: string;
  /** True for the account named by ADMIN_EMAIL, the only one that manages the others. */
  isMain: boolean;
  /** False for a former main account, once ADMIN_EMAIL names another one. */
  hasAccess: boolean;
  mustChangePassword: boolean;
  createdAt: Date;
};

/**
 * Write an address in the form used by the comparisons.
 *
 * Args :
 * email (string): typed address.
 *
 * Return :
 * The address without spaces around it, in lower case (string)
 */
export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Read the address of the main account from the environment.
 *
 * Return :
 * The normalised address, or null when it is missing or wrong (string | null)
 */
export function readMainAdminEmail(): string | null {
  const email: string = normaliseEmail(process.env.ADMIN_EMAIL ?? "");
  return isValidEmail(email) ? email : null;
}

/**
 * Convert a database row to an account.
 *
 * Args :
 * row (RowDataPacket): row of the table admin_accounts.
 *
 * Return :
 * The account, without its password (AdminAccount)
 */
export function toAdminAccount(row: RowDataPacket): AdminAccount {
  const isMain: boolean = row.email === readMainAdminEmail();
  return {
    id: row.id, email: row.email, isMain, hasAccess: isMain || !row.is_main,
    mustChangePassword: Boolean(row.must_change_password),
    // The pool returns date times as UTC texts
    createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`),
  };
}

/**
 * List every account, oldest first.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 *
 * Return :
 * The accounts (Promise<AdminAccount[]>)
 */
export async function listAdminAccounts(db: Queryable): Promise<AdminAccount[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM admin_accounts ORDER BY id");
  return rows.map(toAdminAccount);
}

/**
 * Refuse a new password that is too short or too long.
 *
 * Args :
 * password (string): new password.
 *
 * Return :
 * Nothing, or an error to show to the admin (void)
 */
function checkNewPassword(password: string): void {
  if (!isValidPassword(password)) {
    throw new AdminError(`Le mot de passe doit contenir entre ${MIN_PASSWORD_LENGTH} et ${MAX_PASSWORD_LENGTH} caractères.`);
  }
}

/**
 * Find an account that the panel can reset or delete, which excludes the main one.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * id (number): account to find.
 *
 * Return :
 * The account, or an error to show to the admin (Promise<AdminAccount>)
 */
async function getManagedAccount(db: Queryable, id: number): Promise<AdminAccount> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM admin_accounts WHERE id = ?", [id]);
  if (!rows[0]) throw new AdminError("Ce compte n'existe plus.");
  const account: AdminAccount = toAdminAccount(rows[0]);
  if (account.isMain) throw new AdminError("Le compte principal se gère sur le serveur.");
  return account;
}

/**
 * Create an account with a temporary password, to replace at the first login.
 *
 * Args :
 * pool (Pool): database pool.
 * typedEmail (string): address of the new admin.
 * password (string): temporary password.
 * now (Date): current instant.
 *
 * Return :
 * The identifier of the account (Promise<number>)
 */
export async function createAdminAccount(pool: Pool, typedEmail: string, password: string, now: Date = new Date()): Promise<number> {
  const email: string = normaliseEmail(typedEmail);
  if (!isValidEmail(email)) throw new AdminError("Indiquez une adresse courriel complète.");
  if (email === readMainAdminEmail()) throw new AdminError("Cette adresse est celle du compte principal.");
  checkNewPassword(password);
  try {
    const [inserted] = await pool.query<ResultSetHeader>(
      "INSERT INTO admin_accounts (email, password_hash, must_change_password, created_at, updated_at) VALUES (?, ?, TRUE, ?, ?)",
      [email, await hashPassword(password), now, now],
    );
    return inserted.insertId;
  } catch (error) {
    if ((error as { code?: string }).code === "ER_DUP_ENTRY") throw new AdminError("Cette adresse a déjà un compte.");
    throw error;
  }
}

/**
 * Give a new temporary password to an admin who forgot theirs, and close their sessions.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): account to change.
 * password (string): temporary password.
 * now (Date): current instant.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function resetAdminPassword(pool: Pool, id: number, password: string, now: Date = new Date()): Promise<void> {
  checkNewPassword(password);
  const hash: string = await hashPassword(password);
  await withTransaction(pool, async (connection) => {
    const account: AdminAccount = await getManagedAccount(connection, id);
    if (!account.hasAccess) throw new AdminError("Cet ancien compte principal n'a plus d'accès. Supprimez-le, puis recréez-le.");
    await connection.query(
      "UPDATE admin_accounts SET password_hash = ?, must_change_password = TRUE, updated_at = ? WHERE id = ?", [hash, now, id],
    );
    await connection.query("DELETE FROM sessions WHERE admin_id = ?", [id]);
    await clearAttempts(connection, account.email);
  });
}

/**
 * Delete an account. The database closes its sessions at the same time.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): account to delete.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function deleteAdminAccount(pool: Pool, id: number): Promise<void> {
  await getManagedAccount(pool, id);
  await pool.query("DELETE FROM admin_accounts WHERE id = ?", [id]);
}

/**
 * Let an admin replace their own password, and close their other sessions.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number): account of the admin.
 * token (string): session to keep open.
 * passwords (object): current and new passwords.
 * now (Date): current instant.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function changeAdminPassword(
  pool: Pool, id: number, token: string, passwords: { current: string; next: string }, now: Date = new Date(),
): Promise<void> {
  checkNewPassword(passwords.next);
  const [rows] = await pool.query<RowDataPacket[]>("SELECT email, password_hash FROM admin_accounts WHERE id = ?", [id]);
  if (!rows[0]) throw new AdminError("Ce compte n'existe plus.");
  // Someone who finds an open session must not be able to guess the password here
  if ((await registerAttempt(pool, rows[0].email, null, now)) !== "allowed") {
    throw new AdminError("Trop d'essais. Attendez 15 minutes avant de recommencer.");
  }
  if (!(await verifyPassword(passwords.current, rows[0].password_hash))) throw new AdminError("Le mot de passe actuel est incorrect.");
  await clearAttempts(pool, rows[0].email);
  if (await verifyPassword(passwords.next, rows[0].password_hash)) {
    throw new AdminError("Choisissez un mot de passe différent de l'actuel.");
  }

  const hash: string = await hashPassword(passwords.next);
  await withTransaction(pool, async (connection) => {
    // The old hash in the condition protects a password that was reset in the meantime
    const [changed] = await connection.query<ResultSetHeader>(
      "UPDATE admin_accounts SET password_hash = ?, must_change_password = FALSE, updated_at = ? WHERE id = ? AND password_hash = ?",
      [hash, now, id, rows[0].password_hash],
    );
    if (changed.affectedRows === 0) throw new AdminError("Ce mot de passe vient de changer. Reconnectez-vous.");
    await connection.query("DELETE FROM sessions WHERE admin_id = ? AND token_hash <> ?", [id, hashToken(token)]);
  });
}

/**
 * Create the main account or replace its password, then close its sessions. Only the server's command calls it.
 *
 * Args :
 * pool (Pool): database pool.
 * password (string): new password.
 * now (Date): current instant.
 *
 * Return :
 * The address of the main account (Promise<string>)
 */
export async function setMainAdminPassword(pool: Pool, password: string, now: Date = new Date()): Promise<string> {
  const email: string | null = readMainAdminEmail();
  if (!email) throw new Error("ADMIN_EMAIL is missing or is not a valid address");
  if (!isValidPassword(password)) {
    throw new Error(`The password must have between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters`);
  }
  const hash: string = await hashPassword(password);
  await withTransaction(pool, async (connection) => {
    await connection.query(
      `INSERT INTO admin_accounts (email, password_hash, must_change_password, is_main, created_at, updated_at)
       VALUES (?, ?, FALSE, TRUE, ?, ?)
       ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), must_change_password = FALSE, is_main = TRUE,
         updated_at = VALUES(updated_at)`,
      [email, hash, now, now],
    );
    await connection.query("DELETE FROM sessions WHERE admin_id = (SELECT id FROM admin_accounts WHERE email = ?)", [email]);
    await clearAttempts(connection, email);
  });
  return email;
}
