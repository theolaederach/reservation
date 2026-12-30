"use server";

import { redirect } from "next/navigation";
import { BookingError } from "@/lib/booking/errors";
import { isGift } from "@/lib/booking/programmes";
import type { Gift } from "@/lib/booking/programmes";
import { AGE_CODES } from "@/lib/booking/pricing";
import type { Party } from "@/lib/booking/pricing";
import { createHold, releaseHold } from "@/lib/booking/reservations";
import { getVisitorHash } from "@/lib/current-visitor";
import { getPool } from "@/lib/db/pool";
import { FARM } from "@/lib/farm";
import { ensureHolderToken, readHolderToken } from "@/lib/holder-cookie";
import { logger } from "@/lib/logger";
import { readVoucherCode } from "@/lib/voucher-cookie";

export type SlotChoice = {
  slug: string;
  date: string;
  startMinute: number;
  durationMinutes: number;
  party: Party;
  optionIds: number[];
  gift: Gift | null;
  // True when the form showed a price with the voucher
  usesVoucher: boolean;
};

const VOUCHER_MESSAGE = "Votre bon ne peut plus être utilisé. Saisissez-le à nouveau dans la page Bons.";

/**
 * Check the shape of data sent by the browser, which can be anything.
 *
 * Args :
 * value (unknown): received data.
 *
 * Return :
 * True when every field has the expected type (boolean)
 */
function isSlotChoice(value: unknown): value is SlotChoice {
  const choice = value as Partial<SlotChoice> | null;
  const party = choice?.party as Partial<Party> | undefined | null;
  return (
    typeof choice?.slug === "string" &&
    typeof choice.date === "string" &&
    Number.isInteger(choice.startMinute) &&
    Number.isInteger(choice.durationMinutes) &&
    typeof choice.usesVoucher === "boolean" &&
    Array.isArray(choice.optionIds) &&
    choice.optionIds.every(Number.isInteger) &&
    (choice.gift === null || isGift(choice.gift)) &&
    typeof party === "object" &&
    party !== null &&
    AGE_CODES.every((code) => Number.isInteger(party[code]))
  );
}

/**
 * Hold the chosen slot, then open the reservation page.
 *
 * Args :
 * choice (SlotChoice): activity, slot, group and programme.
 *
 * Return :
 * A message for the customer when the slot could not be held (Promise<string>)
 */
export async function bookSlot(choice: SlotChoice): Promise<string> {
  if (!isSlotChoice(choice)) return "Votre demande est incomplète. Rechargez la page et recommencez.";
  try {
    const voucherCode: string | null = choice.usesVoucher ? await readVoucherCode() : null;
    // Never charge the full price to someone who saw a reduced one
    if (choice.usesVoucher && !voucherCode) return VOUCHER_MESSAGE;
    await createHold(getPool(), {
      ...choice, voucherCode, holderToken: await ensureHolderToken(), visitorHash: await getVisitorHash(),
    });
  } catch (error) {
    if (error instanceof BookingError) {
      if (error.code === "too_many_holds") {
        return `Trop de créneaux ont été bloqués depuis votre connexion. Réessayez plus tard ou appelez la ferme au ${FARM.phone}.`;
      }
      if (error.code === "voucher_unusable") return VOUCHER_MESSAGE;
      if (error.code === "voucher_too_late") return "Cette date dépasse la validité de votre bon. Choisissez une date plus proche.";
      if (error.code === "adults_missing") return "Il manque des adultes pour ce groupe. Rechargez la page pour voir le nombre demandé.";
      if (error.code === "session_full") return "Il ne reste plus assez de places ce samedi. Choisissez une autre date.";
      return error.code === "slot_unavailable"
        ? "Ce créneau vient d'être pris. Choisissez une autre heure."
        : "Cette réservation n'est pas possible. Vérifiez votre groupe, la durée et le programme.";
    }
    logger.error("Hold creation failed", { error, slug: choice.slug, date: choice.date });
    return "Le créneau n'a pas pu être bloqué. Réessayez dans quelques instants.";
  }
  redirect("/reservation");
}

/**
 * Free the slot held by this browser, then go back to its activity.
 *
 * Args :
 * slug (string): address of the activity.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function giveUpSlot(slug: string): Promise<void> {
  const token: string | null = await readHolderToken();
  if (token) await releaseHold(getPool(), token);
  // Accept a plain slug only, never an outside address
  redirect(/^[a-z0-9-]+$/.test(slug) ? `/${slug}` : "/");
}
