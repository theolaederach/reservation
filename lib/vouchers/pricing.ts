import { getQuotes } from "../booking/pricing.ts";
import type { Party, Rate } from "../booking/pricing.ts";

/** What the booking form needs to know about a voucher. Party and duration are null for a discount. */
export type VoucherOffer = {
  code: string;
  valueCents: number;
  durationMinutes: number | null;
  party: Party | null;
  expiresOn: string;
};

export type VoucherSplit = {
  coveredCents: number;
  dueCents: number;
  // Part of the voucher that nobody gets back
  lostCents: number;
};

/**
 * Compute what a voucher is worth today.
 *
 * An activity voucher guarantees its formula, so a higher price since the purchase costs nothing.
 *
 * Args :
 * voucher (object): value, duration and group of the voucher.
 * rates (Rate[]): current rates of the activity.
 *
 * Return :
 * The amount in centimes (number)
 */
export function getCreditCents(
  voucher: Pick<VoucherOffer, "valueCents" | "durationMinutes" | "party">, rates: Rate[],
): number {
  if (voucher.party === null) return voucher.valueCents;
  const current: number =
    getQuotes(rates, voucher.party).find((quote) => quote.durationMinutes === voucher.durationMinutes)?.priceCents ?? 0;
  return Math.max(voucher.valueCents, current);
}

/**
 * Share a price between a voucher and the customer.
 *
 * Args :
 * priceCents (number): full price of the reservation.
 * creditCents (number): what the voucher is worth.
 *
 * Return :
 * The covered, due and lost amounts (VoucherSplit)
 */
export function splitPrice(priceCents: number, creditCents: number): VoucherSplit {
  return {
    coveredCents: Math.min(priceCents, creditCents),
    dueCents: Math.max(0, priceCents - creditCents),
    lostCents: Math.max(0, creditCents - priceCents),
  };
}
