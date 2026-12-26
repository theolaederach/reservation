import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";

const COOKIE_NAME = "holder";

/**
 * Read the token that links this browser to its held slot.
 *
 * Return :
 * The token, or null when the browser has none (Promise<string | null>)
 */
export async function readHolderToken(): Promise<string | null> {
  const value: string | undefined = (await cookies()).get(COOKIE_NAME)?.value;
  return value && /^[0-9a-f]{64}$/.test(value) ? value : null;
}

/**
 * Get this browser's token, creating it on the first booking.
 *
 * Only works in a Server Action or Route Handler, where cookies can be written.
 *
 * Return :
 * The token (Promise<string>)
 */
export async function ensureHolderToken(): Promise<string> {
  const token: string = (await readHolderToken()) ?? randomBytes(32).toString("hex");
  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 86_400,
  });
  return token;
}
