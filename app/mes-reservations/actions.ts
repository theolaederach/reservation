"use server";

import type { RowDataPacket } from "mysql2/promise";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { requestLoginCode, verifyLoginCode } from "@/lib/auth/login-codes";
import { isPublicId } from "@/lib/booking/reservations";
import { getVisitorHash } from "@/lib/current-visitor";
import { getPool } from "@/lib/db/pool";
import { logger } from "@/lib/logger";
import { buildLoginCodeMail } from "@/lib/mail/login-code";
import { sendMail } from "@/lib/mail/mailer";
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
 * Send a login code to a known customer.
 *
 * The answer is the same for every address, so nobody can learn who booked here.
 *
 * Args :
 * typedEmail (string): address typed in the form.
 *
 * Return :
 * The next step of the form (Promise<LoginState>)
 */
export async function askLoginCode(typedEmail: string): Promise<LoginState> {
  const email: string = String(typedEmail).trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { email: "", message: "Indiquez une adresse complète, par exemple nom@exemple.ch.", isError: true };
  }
  // Work done after the answer cannot reveal a known address by its duration
  after(async () => {
    try {
      if ((await findUserId(email)) === null) return;
      await requestLoginCode(getPool(), email, await getVisitorHash(), (code) => sendMail(buildLoginCodeMail(email, code)));
    } catch (error) {
      logger.error("Login code could not be sent", { error });
    }
  });
  return { email, message: "Si une réservation existe avec cette adresse, un code arrive dans la minute.", isError: false };
}

/**
 * Sign in with a code, then open the requested reservation or the list.
 *
 * Args :
 * email (string): address that received the code.
 * typedCode (string): code typed by the customer.
 * nextId (string | null): reservation to open after the login.
 *
 * Return :
 * The reason of a refusal (Promise<LoginState>)
 */
export async function signInWithCode(email: string, typedCode: string, nextId: string | null): Promise<LoginState> {
  const code: string = String(typedCode).replace(/\s/g, "");
  if (typeof email !== "string" || !/^\d{6}$/.test(code)) {
    return { email: String(email), message: "Le code contient 6 chiffres.", isError: true };
  }
  try {
    const userId: number | null = await findUserId(email);
    if (userId === null || !(await verifyLoginCode(getPool(), email, code))) {
      return { email, message: "Ce code est faux ou n'est plus valable. Après 5 essais, demandez un nouveau code.", isError: true };
    }
    await startSession(userId);
  } catch (error) {
    logger.error("Customer login failed", { error });
    return { email, message: "Le code n'a pas pu être vérifié. Réessayez dans quelques instants.", isError: true };
  }
  redirect(typeof nextId === "string" && isPublicId(nextId) ? `/reservation/${nextId}` : "/mes-reservations");
}
