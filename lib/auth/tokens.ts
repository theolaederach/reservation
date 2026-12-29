import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

/**
 * Create a random secret for a cookie.
 *
 * Return :
 * 64 hexadecimal characters (string)
 */
export function createToken(): string {
  return randomBytes(32).toString("hex");
}

/**
 * Hash a random token, so the database never stores it.
 *
 * Args :
 * token (string): token created by createToken.
 *
 * Return :
 * The SHA-256 hash in hexadecimal (string)
 */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Create a 6-digit login code.
 *
 * Return :
 * The code, with leading zeros (string)
 */
export function createCode(): string {
  return String(randomInt(1_000_000)).padStart(6, "0");
}

/**
 * Hash a login code with the server's secret.
 *
 * A plain hash of 6 digits could be reversed by trying every code.
 *
 * Args :
 * email (string): address that receives the code.
 * code (string): 6-digit code.
 *
 * Return :
 * The HMAC in hexadecimal (string)
 */
export function hashCode(email: string, code: string): string {
  return signText(`${email}:${code}`);
}

/**
 * Hash a network address with the server's secret.
 *
 * A plain hash could be reversed by trying every address.
 *
 * Args :
 * address (string): network address of a visitor.
 *
 * Return :
 * The HMAC in hexadecimal (string)
 */
export function hashVisitor(address: string): string {
  return signText(`visitor:${address}`);
}

/**
 * Hash the address of a login attempt with the server's secret, so typed addresses are never stored.
 *
 * Args :
 * email (string): normalised address.
 *
 * Return :
 * The HMAC in hexadecimal (string)
 */
export function hashAdminEmail(email: string): string {
  return signText(`admin:${email}`);
}

/**
 * Sign the unsubscribe link of a subscriber, so nobody can guess the link of someone else.
 *
 * Args :
 * userId (number): subscriber.
 *
 * Return :
 * The HMAC in hexadecimal (string)
 */
export function signUnsubscribe(userId: number): string {
  return signText(`unsubscribe:${userId}`);
}

/**
 * Hash a text with the server's secret.
 *
 * Args :
 * text (string): text to hash.
 *
 * Return :
 * The HMAC in hexadecimal (string)
 */
function signText(text: string): string {
  const secret: string = process.env.SESSION_SECRET ?? "";
  if (secret.length < 32) throw new Error("SESSION_SECRET must have at least 32 characters");
  return createHmac("sha256", secret).update(text).digest("hex");
}

/**
 * Compare two hashes without revealing where they differ.
 *
 * Args :
 * a (string): first hash in hexadecimal.
 * b (string): second hash in hexadecimal.
 *
 * Return :
 * True when they are identical (boolean)
 */
export function isSameHash(a: string, b: string): boolean {
  const left: Buffer = Buffer.from(a, "hex");
  const right: Buffer = Buffer.from(b, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}
