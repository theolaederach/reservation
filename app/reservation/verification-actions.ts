"use server";

import { refresh } from "next/cache";
import { deleteSession } from "@/lib/auth/sessions";
import { attachCustomer, getActiveHold, saveContact } from "@/lib/booking/reservations";
import type { Reservation } from "@/lib/booking/reservations";
import { processCode, processContact, processResend } from "@/lib/checkout";
import type { CheckoutItem, CodeState, ContactState } from "@/lib/checkout";
import { getPool } from "@/lib/db/pool";
import { readHolderToken } from "@/lib/holder-cookie";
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
    save: (contact, wantsNewsletter) => saveContact(getPool(), hold.publicId, token, contact, wantsNewsletter),
    attach: (email) => attachCustomer(getPool(), hold.publicId, token, email),
  };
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
  return processContact(form, findHold, EXPIRED_MESSAGE);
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
