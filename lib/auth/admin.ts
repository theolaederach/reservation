import type { Pool, RowDataPacket } from "mysql2/promise";
import type { Queryable } from "../booking/calendar.ts";
import { normaliseEmail, readMainAdminEmail, toAdminAccount } from "./admin-accounts.ts";
import type { AdminAccount } from "./admin-accounts.ts";
import { clearAttempts, registerAttempt } from "./login-attempts.ts";
import type { AttemptResult } from "./login-attempts.ts";
import { verifyLoginCode } from "./login-codes.ts";
import { verifyPassword } from "./passwords.ts";
import { createToken, hashToken } from "./tokens.ts";

export const REMEMBERED_SESSION_DAYS = 7;
const SESSION_HOURS = 12;

export type Credentials = { email: string; password: string };

export type CredentialsError = "not_configured" | "locked" | "visitor_limit" | "wrong_credentials";

export type LoginResult = { token: string } | { error: CredentialsError | "wrong_code" };

/**
 * Check an address and a password, the first of the two login steps.
 *
 * The answer is the same for an unknown address and for a wrong password.
 *
 * Args :
 * pool (Pool): database pool.
 * credentials (Credentials): address and password typed in the form.
 * visitorHash (string | null): visitor who tries, null when unknown.
 * now (Date): current instant.
 *
 * Return :
 * The account, or the reason of the refusal (Promise<{ account: AdminAccount } | { error: CredentialsError }>)
 */
export async function checkAdminCredentials(
  pool: Pool, credentials: Credentials, visitorHash: string | null, now: Date = new Date(),
): Promise<{ account: AdminAccount } | { error: CredentialsError }> {
  if (!readMainAdminEmail()) return { error: "not_configured" };
  const email: string = normaliseEmail(credentials.email);
  const attempt: AttemptResult = await registerAttempt(pool, email, visitorHash, now);
  if (attempt !== "allowed") return { error: attempt };

  const [rows] = await pool.query<RowDataPacket[]>("SELECT * FROM admin_accounts WHERE email = ?", [email]);
  const account: AdminAccount | null = rows[0] ? toAdminAccount(rows[0]) : null;
  const isRight: boolean = await verifyPassword(credentials.password, account?.hasAccess ? rows[0].password_hash : null);
  if (!account || !isRight) return { error: "wrong_credentials" };

  await clearAttempts(pool, email);
  return { account };
}

/**
 * Open a session with the password and the code received by email.
 *
 * The password is checked again, because the browser alone says that the first step succeeded.
 *
 * Args :
 * pool (Pool): database pool.
 * credentials (Credentials & { code: string }): address, password and code.
 * isRemembered (boolean): true for a session of 7 days, false for 12 hours.
 * visitorHash (string | null): visitor who tries, null when unknown.
 * now (Date): current instant.
 *
 * Return :
 * The session token, or the reason of the refusal (Promise<LoginResult>)
 */
export async function openAdminSession(
  pool: Pool, credentials: Credentials & { code: string }, isRemembered: boolean, visitorHash: string | null, now: Date = new Date(),
): Promise<LoginResult> {
  const checked = await checkAdminCredentials(pool, credentials, visitorHash, now);
  if ("error" in checked) return checked;
  if (!(await verifyLoginCode(pool, checked.account.email, credentials.code, now, "admin"))) return { error: "wrong_code" };

  const token: string = createToken();
  const hours: number = isRemembered ? REMEMBERED_SESSION_DAYS * 24 : SESSION_HOURS;
  await pool.query(
    "INSERT INTO sessions (token_hash, role, admin_id, expires_at, created_at) VALUES (?, 'admin', ?, ?, ?)",
    [hashToken(token), checked.account.id, new Date(now.getTime() + hours * 3_600_000), now],
  );
  return { token };
}

/**
 * Find the admin who owns a session.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * token (string): token from the cookie.
 * now (Date): current instant.
 *
 * Return :
 * The account, or null when the session is not valid or the account lost its access (Promise<AdminAccount | null>)
 */
export async function getSessionAdmin(db: Queryable, token: string, now: Date = new Date()): Promise<AdminAccount | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT a.* FROM sessions s JOIN admin_accounts a ON a.id = s.admin_id
     WHERE s.token_hash = ? AND s.role = 'admin' AND s.expires_at > ?`,
    [hashToken(token), now],
  );
  const account: AdminAccount | null = rows[0] ? toAdminAccount(rows[0]) : null;
  return account?.hasAccess ? account : null;
}
