"use server";

import { refresh } from "next/cache";
import { requestLoginCode, verifyLoginCode } from "@/lib/auth/login-codes";
import type { CodeRequestResult } from "@/lib/auth/login-codes";
import { deleteSession } from "@/lib/auth/sessions";
import type { Customer } from "@/lib/auth/sessions";
import { normaliseContact, validateContact } from "@/lib/booking/contact";
import type { ContactErrors, ContactFields } from "@/lib/booking/contact";
import { BookingError } from "@/lib/booking/errors";
import { attachCustomer, getActiveHold, saveContact } from "@/lib/booking/reservations";
import type { Reservation } from "@/lib/booking/reservations";
import { getVisitorHash } from "@/lib/current-visitor";
import { getPool } from "@/lib/db/pool";
import { FARM } from "@/lib/farm";
import { readHolderToken } from "@/lib/holder-cookie";
import { logger } from "@/lib/logger";
import { buildLoginCodeMail } from "@/lib/mail/login-code";
import { sendMail } from "@/lib/mail/mailer";
import { clearSessionToken, getCurrentCustomer, readSessionToken, startSession } from "@/lib/session-cookie";

export type ContactState = {
  errors: ContactErrors & { terms?: string };
  message: string;
  values: ContactFields & { newsletter: boolean; terms: boolean };
};

export type CodeState = {
  message: string;
  isError: boolean;
};

const EXPIRED_MESSAGE = "Le délai pour terminer est écoulé. Choisissez à nouveau votre créneau.";
const CODE_MESSAGES: Record<CodeRequestResult, string> = {
  sent: "Un nouveau code a été envoyé.",
  too_soon: "Attendez une minute avant de demander un nouveau code.",
  too_many: "Trop de codes ont été demandés pour cette adresse. Réessayez dans une heure.",
  visitor_limit: `Trop de codes ont été demandés depuis votre connexion. Réessayez dans une heure ou appelez la ferme au ${FARM.phone}.`,
};

/**
 * Read one text field of a form.
 *
 * Args :
 * form (FormData): submitted form.
 * name (string): field name.
 *
 * Return :
 * The text, empty when it is missing or not a text (string)
 */
function readText(form: FormData, name: string): string {
  const value: FormDataEntryValue | null = form.get(name);
  return typeof value === "string" ? value : "";
}

/**
 * Find the slot held by this browser.
 *
 * Return :
 * The token and the hold, or null when there is none (Promise<{ token: string; hold: Reservation } | null>)
 */
async function findHold(): Promise<{ token: string; hold: Reservation } | null> {
  const token: string | null = await readHolderToken();
  const hold: Reservation | null = token ? await getActiveHold(getPool(), token) : null;
  return token && hold ? { token, hold } : null;
}

/**
 * Send a login code by email.
 *
 * Args :
 * email (string): normalised address.
 *
 * Return :
 * "sent", or the reason why no code was sent (Promise<CodeRequestResult>)
 */
async function sendCode(email: string): Promise<CodeRequestResult> {
  return requestLoginCode(getPool(), email, await getVisitorHash(), (code) => sendMail(buildLoginCodeMail(email, code)));
}

/**
 * Save the customer's details, then send a code unless this address is already signed in.
 *
 * Args :
 * _previous (ContactState): previous form state, unused.
 * form (FormData): submitted form.
 *
 * Return :
 * The messages and values to show again (Promise<ContactState>)
 */
export async function submitContact(_previous: ContactState, form: FormData): Promise<ContactState> {
  const contact: ContactFields = normaliseContact({
    name: readText(form, "name"),
    email: readText(form, "email"),
    phone: readText(form, "phone"),
    comment: readText(form, "comment"),
  });
  const terms: boolean = form.get("terms") === "on";
  const newsletter: boolean = form.get("newsletter") === "on";
  const values = { ...contact, terms, newsletter };
  const errors: ContactState["errors"] = validateContact(contact);
  if (!terms) errors.terms = "Acceptez les conditions pour continuer.";
  if (Object.keys(errors).length > 0) return { errors, message: "", values };

  try {
    const found = await findHold();
    if (!found) return { errors: {}, message: EXPIRED_MESSAGE, values };
    const { token, hold } = found;
    const customer: Customer | null = await getCurrentCustomer();

    if (customer?.email === contact.email) {
      await saveContact(getPool(), hold.publicId, token, contact, newsletter);
      await attachCustomer(getPool(), hold.publicId, token, contact.email);
    } else {
      const result: CodeRequestResult = await sendCode(contact.email);
      if (result === "too_many" || result === "visitor_limit") return { errors: {}, message: CODE_MESSAGES[result], values };
      // "too_soon" means a code was sent less than a minute ago and still works
      await saveContact(getPool(), hold.publicId, token, contact, newsletter);
    }
  } catch (error) {
    if (error instanceof BookingError) return { errors: {}, message: EXPIRED_MESSAGE, values };
    logger.error("Contact details could not be processed", { error });
    return { errors: {}, message: "Le code n'a pas pu être envoyé. Réessayez dans quelques instants.", values };
  }
  refresh();
  return { errors: {}, message: "", values };
}

/**
 * Check the code, then sign the customer in and link the reservation to them.
 *
 * Args :
 * _previous (CodeState): previous form state, unused.
 * form (FormData): submitted form.
 *
 * Return :
 * The message to show (Promise<CodeState>)
 */
export async function submitCode(_previous: CodeState, form: FormData): Promise<CodeState> {
  const code: string = readText(form, "code").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { message: "Le code contient 6 chiffres.", isError: true };
  try {
    const found = await findHold();
    if (!found?.hold.contact) return { message: EXPIRED_MESSAGE, isError: true };
    const { token, hold } = found;
    const email: string = found.hold.contact.email;
    if (!(await verifyLoginCode(getPool(), email, code))) {
      return { message: "Ce code est faux ou n'est plus valable. Après 5 essais, demandez un nouveau code.", isError: true };
    }
    const userId: number = await attachCustomer(getPool(), hold.publicId, token, email);
    await startSession(userId);
  } catch (error) {
    if (error instanceof BookingError) return { message: EXPIRED_MESSAGE, isError: true };
    logger.error("Code verification failed", { error });
    return { message: "Le code n'a pas pu être vérifié. Réessayez dans quelques instants.", isError: true };
  }
  refresh();
  return { message: "", isError: false };
}

/**
 * Send another code to the address already typed.
 *
 * Return :
 * The message to show (Promise<CodeState>)
 */
export async function resendCode(): Promise<CodeState> {
  try {
    const found = await findHold();
    if (!found?.hold.contact) return { message: EXPIRED_MESSAGE, isError: true };
    const result: CodeRequestResult = await sendCode(found.hold.contact.email);
    return { message: CODE_MESSAGES[result], isError: result !== "sent" };
  } catch (error) {
    logger.error("Code could not be sent again", { error });
    return { message: "Le code n'a pas pu être envoyé. Réessayez dans quelques instants.", isError: true };
  }
}

/**
 * Sign the customer out of this browser.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function signOut(): Promise<void> {
  const token: string | null = await readSessionToken();
  if (token) await deleteSession(getPool(), token);
  await clearSessionToken();
  refresh();
}
