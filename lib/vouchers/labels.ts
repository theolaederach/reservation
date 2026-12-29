import { formatShortDate } from "../format.ts";
import type { Tone } from "../tone.ts";
import { getVoucherState } from "./lookup.ts";
import type { Voucher, VoucherState } from "./lookup.ts";

const STATE_LABELS: Record<Exclude<VoucherState, "valid" | "expired">, string> = {
  unpaid: "Paiement en cours", used: "Utilisé", in_use: "Réservation en cours", disabled: "Désactivé",
};

const STATE_TONES: Record<VoucherState, Tone> = {
  valid: "good", unpaid: "waiting", in_use: "waiting", used: "muted", expired: "bad", disabled: "bad",
};

/**
 * Choose the colour of a voucher.
 *
 * Args :
 * voucher (Voucher): voucher to show.
 * now (Date): current instant.
 *
 * Return :
 * The meaning of the colour (Tone)
 */
export function getVoucherTone(voucher: Voucher, now: Date = new Date()): Tone {
  return STATE_TONES[getVoucherState(voucher, now)];
}

/**
 * Describe the state of a voucher in a few words.
 *
 * Args :
 * voucher (Voucher): voucher to describe.
 * now (Date): current instant.
 *
 * Return :
 * The description (string)
 */
export function describeVoucherState(voucher: Voucher, now: Date = new Date()): string {
  const state: VoucherState = getVoucherState(voucher, now);
  if (state === "valid" || state === "expired") {
    return `${state === "valid" ? "Valable jusqu'au" : "Expiré le"} ${formatShortDate(voucher.expiresOn ?? "")}`;
  }
  return STATE_LABELS[state];
}
