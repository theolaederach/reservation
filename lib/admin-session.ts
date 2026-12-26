import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_SESSION_DAYS, isAdminSession } from "./auth/admin";
import { getPool } from "./db/pool";

const COOKIE_NAME = "admin";
const COOKIE_PATH = "/admin";

/**
 * Read the admin token of this browser.
 *
 * Return :
 * The token, or null when there is none (Promise<string | null>)
 */
export async function readAdminToken(): Promise<string | null> {
  const value: string | undefined = (await cookies()).get(COOKIE_NAME)?.value;
  return value && /^[0-9a-f]{64}$/.test(value) ? value : null;
}

/**
 * Store the admin token in this browser.
 *
 * Args :
 * token (string): token of a new session.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function writeAdminToken(token: string): Promise<void> {
  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    // The cookie never leaves the panel
    path: COOKIE_PATH,
    maxAge: ADMIN_SESSION_DAYS * 86_400,
  });
}

/**
 * Remove the admin token from this browser.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function clearAdminToken(): Promise<void> {
  (await cookies()).delete({ name: COOKIE_NAME, path: COOKIE_PATH });
}

/**
 * Stop the request unless it comes from the admin.
 *
 * Every admin page and every admin action must call this first.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function requireAdmin(): Promise<void> {
  const token: string | null = await readAdminToken();
  if (!token || !(await isAdminSession(getPool(), token))) redirect("/admin/connexion");
}
