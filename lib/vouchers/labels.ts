import { formatDate } from "../format.ts";
import { getVoucherState } from "./lookup.ts";
import type { Voucher, VoucherState } from "./lookup.ts";

const STATE_LABELS: Record<Exclude<VoucherState, "valid" | "expired">, string> = {
  unpaid: "Paiement en cours", used: "Utilisé", in_use: "Réservation en cours", disabled: "Désactivé",
};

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
    return `${state === "valid" ? "Valable jusqu'au" : "Expiré le"} ${formatDate(voucher.expiresOn ?? "")}`;
  }
  return STATE_LABELS[state];
}
