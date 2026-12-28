import type { Voucher } from "./lookup.ts";
import type { VoucherOffer } from "./pricing.ts";

/**
 * Keep what the browser may see: never the details of the buyer or the note for the farm.
 *
 * Args :
 * voucher (Voucher): usable voucher.
 *
 * Return :
 * The offer, or null for an unpaid voucher (VoucherOffer | null)
 */
export function toOffer({ code, expiresOn, valueCents, durationMinutes, party }: Voucher): VoucherOffer | null {
  return code && expiresOn ? { code, expiresOn, valueCents, durationMinutes, party } : null;
}
