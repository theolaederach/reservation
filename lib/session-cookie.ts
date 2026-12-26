import { cookies } from "next/headers";
import { createCustomerSession, deleteSession, getSessionCustomer, SESSION_DAYS } from "./auth/sessions";
import type { Customer } from "./auth/sessions";
import { getPool } from "./db/pool";

const COOKIE_NAME = "session";

/**
 * Read the session token of this browser.
 *
 * Return :
 * The token, or null when the visitor is not signed in (Promise<string | null>)
 */
export async function readSessionToken(): Promise<string | null> {
  const value: string | undefined = (await cookies()).get(COOKIE_NAME)?.value;
  return value && /^[0-9a-f]{64}$/.test(value) ? value : null;
}

/**
 * Store the session token in this browser.
 *
 * Args :
 * token (string): token of a new session.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function writeSessionToken(token: string): Promise<void> {
  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
}

/**
 * Sign a customer in on this browser, replacing any earlier session.
 *
 * Args :
 * userId (number): customer who proved their identity.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function startSession(userId: number): Promise<void> {
  const oldToken: string | null = await readSessionToken();
  if (oldToken) await deleteSession(getPool(), oldToken);
  await writeSessionToken(await createCustomerSession(getPool(), userId));
}

/**
 * Remove the session token from this browser.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function clearSessionToken(): Promise<void> {
  (await cookies()).delete(COOKIE_NAME);
}

/**
 * Get the signed-in customer.
 *
 * Return :
 * The customer, or null for a visitor (Promise<Customer | null>)
 */
export async function getCurrentCustomer(): Promise<Customer | null> {
  const token: string | null = await readSessionToken();
  return token ? getSessionCustomer(getPool(), token) : null;
}
