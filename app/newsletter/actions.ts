"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { Customer } from "@/lib/auth/sessions";
import { getPool } from "@/lib/db/pool";
import { logger } from "@/lib/logger";
import { readUnsubscribeLink, setSubscription } from "@/lib/newsletter/subscription";
import { getCurrentCustomer } from "@/lib/session-cookie";

/**
 * Turn the newsletter on or off for the signed-in customer.
 *
 * Args :
 * isOn (boolean): true to subscribe.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function changeSubscription(isOn: boolean): Promise<void> {
  // The customer always comes from the session, never from the browser
  const customer: Customer | null = await getCurrentCustomer();
  if (customer) {
    try {
      await setSubscription(getPool(), customer.id, isOn === true);
    } catch (error) {
      logger.error("Subscription could not be changed", { error });
      throw error;
    }
  }
  refresh();
}

/**
 * Unsubscribe from the link of a newsletter, without a login.
 *
 * Args :
 * form (FormData): signed parameters of the link.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function confirmUnsubscribe(form: FormData): Promise<void> {
  const userId: number | null = readUnsubscribeLink(form.get("u"), form.get("s"));
  if (userId === null) redirect("/newsletter/desinscription");
  try {
    await setSubscription(getPool(), userId, false);
  } catch (error) {
    logger.error("Unsubscribe failed", { error });
    throw error;
  }
  redirect("/newsletter/desinscription?fait=1");
}
