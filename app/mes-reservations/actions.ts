"use server";

import type { RowDataPacket } from "mysql2/promise";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { requestLoginCode, verifyLoginCode } from "@/lib/auth/login-codes";
import { isValidEmail } from "@/lib/booking/contact";
import { isPublicId } from "@/lib/booking/reservations";
import { getVisitorHash } from "@/lib/current-visitor";
import { getPool } from "@/lib/db/pool";
import { logger } from "@/lib/logger";
import { buildLoginCodeMail } from "@/lib/mail/login-code";
import { sendMail } from "@/lib/mail/mailer";
import { ensureCustomer } from "@/lib/newsletter/subscription";
import { startSession } from "@/lib/session-cookie";

export type LoginState = { email: string; message: string; isError: boolean };

/**
 * Find a customer by address.
 *
 * Args :
 * email (string): normalised address.
 *
 * Return :
 * The customer's identifier, or null when unknown (Promise<number | null>)
 */
async function findUserId(email: string): Promise<number | null> {
  const [rows] = await getPool().query<RowDataPacket[]>("SELECT id FROM users WHERE email = ?", [email]);
  return rows[0]?.id ?? null;
}

/**
 * Send a login code to a known customer, or to any address for the newsletter.
 *
 * The answer never tells whether the address is known, so nobody can learn who booked here.
 *
 * Args :
 * typedEmail (string): address typed in the form.
 * isForNewsletter (boolean): true to accept an address without an account.
 *
 * Return :
 * The next step of the form (Promise<LoginState>)
 */
export async function askLoginCode(typedEmail: string, isForNewsletter: boolean = false): Promise<LoginState> {
  const email: string = String(typedEmail).trim().toLowerCase();
  if (!isValidEmail(email)) {
    return { email: "", message: "Indiquez une adresse complète, par exemple nom@exemple.ch.", isError: true };
  }
  // Work done after the answer cannot reveal a known address by its duration
  after(async () => {
    try {
      if (!isForNewsletter && (await findUserId(email)) === null) return;
      await requestLoginCode(getPool(), email, await getVisitorHash(), (code) => sendMail(buildLoginCodeMail(email, code)));
    } catch (error) {
      logger.error("Login code could not be sent", { error });
    }
  });
  const message: string = isForNewsletter
    ? "Un code arrive dans la minute. Vérifiez aussi vos courriers indésirables."
    : "Si une réservation existe avec cette adresse, un code arrive dans la minute.";
  return { email, message, isError: false };
}

/**
 * Sign in with a code, then open the requested reservation, the list or the newsletter page.
 *
 * Args :
 * email (string): address that received the code.
 * typedCode (string): code typed by the customer.
 * nextId (string | null): reservation to open after the login.
 * isForNewsletter (boolean): true to create a missing account and open the newsletter page.
 *
 * Return :
 * The reason of a refusal (Promise<LoginState>)
 */
export async function signInWithCode(
  email: string, typedCode: string, nextId: string | null, isForNewsletter: boolean = false,
): Promise<LoginState> {
  const code: string = String(typedCode).replace(/\s/g, "");
  if (typeof email !== "string" || !/^\d{6}$/.test(code)) {
    return { email: String(email), message: "Le code contient 6 chiffres.", isError: true };
  }
  try {
    const isVerified: boolean = await verifyLoginCode(getPool(), email, code);
    // The account is created only once the code proves the address
    const userId: number | null = !isVerified ? null : isForNewsletter ? await ensureCustomer(getPool(), email) : await findUserId(email);
    if (userId === null) {
      return { email, message: "Ce code est faux ou n'est plus valable. Après 5 essais, demandez un nouveau code.", isError: true };
    }
    await startSession(userId);
  } catch (error) {
    logger.error("Customer login failed", { error });
    return { email, message: "Le code n'a pas pu être vérifié. Réessayez dans quelques instants.", isError: true };
  }
  if (isForNewsletter) redirect("/newsletter");
  redirect(typeof nextId === "string" && isPublicId(nextId) ? `/reservation/${nextId}` : "/mes-reservations");
}
