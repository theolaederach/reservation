import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getSessionAdmin, REMEMBERED_SESSION_DAYS } from "./auth/admin";
import type { AdminAccount } from "./auth/admin-accounts";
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
 * isRemembered (boolean): true to keep it after the browser closes.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function writeAdminToken(token: string, isRemembered: boolean): Promise<void> {
  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    // The cookie never leaves the panel
    path: COOKIE_PATH,
    // Without a duration, the browser removes the cookie when it closes
    maxAge: isRemembered ? REMEMBERED_SESSION_DAYS * 86_400 : undefined,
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
 * Get the signed-in admin. The answer is shared by the whole page.
 *
 * Return :
 * The account, or null for anyone else (Promise<AdminAccount | null>)
 */
export const getCurrentAdmin = cache(async (): Promise<AdminAccount | null> => {
  const token: string | null = await readAdminToken();
  return token ? getSessionAdmin(getPool(), token) : null;
});

/**
 * Stop the request unless it comes from an admin, even one who must still replace a temporary password.
 *
 * Only the password page uses it: everything else calls requireAdmin.
 *
 * Return :
 * The signed-in admin (Promise<AdminAccount>)
 */
export async function requireSignedInAdmin(): Promise<AdminAccount> {
  const admin: AdminAccount | null = await getCurrentAdmin();
  if (!admin) redirect("/admin/connexion");
  return admin;
}

/**
 * Stop the request unless it comes from an admin with their own password.
 *
 * Every admin page and every admin action must call this first.
 *
 * Return :
 * The signed-in admin (Promise<AdminAccount>)
 */
export async function requireAdmin(): Promise<AdminAccount> {
  const admin: AdminAccount = await requireSignedInAdmin();
  if (admin.mustChangePassword) redirect("/admin/mot-de-passe");
  return admin;
}

/**
 * Stop the request unless it comes from the main admin, the only one who manages the accounts.
 *
 * Return :
 * The main admin (Promise<AdminAccount>)
 */
export async function requireMainAdmin(): Promise<AdminAccount> {
  const admin: AdminAccount = await requireAdmin();
  if (!admin.isMain) redirect("/admin");
  return admin;
}
