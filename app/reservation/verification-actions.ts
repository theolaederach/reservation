"use server";

import { refresh } from "next/cache";
import { deleteSession } from "@/lib/auth/sessions";
import { findBan, getBannedMessage } from "@/lib/bans";
import type { Ban } from "@/lib/bans";
import type { ContactFields } from "@/lib/booking/contact";
import { attachCustomer, getActiveHold, releaseHold, saveContact } from "@/lib/booking/reservations";
import type { Reservation } from "@/lib/booking/reservations";
import { processCode, processContact, processResend } from "@/lib/checkout";
import type { CheckoutItem, CodeState, ContactState } from "@/lib/checkout";
import { getPool } from "@/lib/db/pool";
import { readHolderToken } from "@/lib/holder-cookie";
import { logger } from "@/lib/logger";
import { clearSessionToken, readSessionToken } from "@/lib/session-cookie";

const EXPIRED_MESSAGE = "Le délai pour terminer est écoulé. Choisissez à nouveau votre créneau.";

/**
 * Find the slot held by this browser.
 *
 * Return :
 * The hold, or null when there is none (Promise<CheckoutItem | null>)
 */
async function findHold(): Promise<CheckoutItem | null> {
  const token: string | null = await readHolderToken();
  const hold: Reservation | null = token ? await getActiveHold(getPool(), token) : null;
  if (!token || !hold) return null;
  return {
    email: hold.contact?.email ?? null,
    save: (contact, wantsNewsletter, group, wantsSupport) =>
      saveContact(getPool(), hold.publicId, token, contact, wantsNewsletter, new Date(), group, wantsSupport),
    attach: (email) => attachCustomer(getPool(), hold.publicId, token, email),
  };
}

/**
 * Turn a banned person away and free their slot for the other customers.
 *
 * Args :
 * contact (ContactFields): normalised details typed by the customer.
 *
 * Return :
 * The message to show, or null when the person is not banned (Promise<string | null>)
 */
async function refuseBanned(contact: ContactFields): Promise<string | null> {
  const ban: Ban | null = await findBan(getPool(), contact);
  if (!ban) return null;
  logger.info("Reservation refused by the ban list", { banId: ban.id });
  const token: string | null = await readHolderToken();
  if (token) await releaseHold(getPool(), token);
  return getBannedMessage(getPool());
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
  const token: string | null = await readHolderToken();
  const hold: Reservation | null = token ? await getActiveHold(getPool(), token) : null;
  return processContact(form, findHold, EXPIRED_MESSAGE, refuseBanned, hold?.audience);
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
  return processCode(form, findHold, EXPIRED_MESSAGE);
}

/**
 * Send another code to the address already typed.
 *
 * Return :
 * The message to show (Promise<CodeState>)
 */
export async function resendCode(): Promise<CodeState> {
  return processResend(findHold, EXPIRED_MESSAGE);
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
