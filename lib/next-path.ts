import { isPublicId } from "./booking/reservations";

const VOUCHER_PREFIX = "bon-";
const INVITATION_PREFIX = "invitation-";

/**
 * Turn the "suite" value of an address into the page to open after the login.
 *
 * Args :
 * next (unknown): identifier of a reservation, alone or after "invitation-", or "bon-" and the identifier of a voucher.
 *
 * Return :
 * A page of this site, null for anything else (string | null)
 */
export function readNextPath(next: unknown): string | null {
  if (typeof next !== "string") return null;
  if (isPublicId(next)) return `/reservation/${next}`;
  const invitedId: string = next.slice(INVITATION_PREFIX.length);
  if (next.startsWith(INVITATION_PREFIX) && isPublicId(invitedId)) return `/reservation/${invitedId}/invitations`;
  const voucherId: string = next.slice(VOUCHER_PREFIX.length);
  return next.startsWith(VOUCHER_PREFIX) && isPublicId(voucherId) ? `/bons/${voucherId}` : null;
}

/**
 * Build the address of the login that opens a voucher afterwards.
 *
 * Args :
 * publicId (string): public identifier of the voucher.
 *
 * Return :
 * The address (string)
 */
export function voucherLoginPath(publicId: string): string {
  return `/mes-reservations?suite=${encodeURIComponent(VOUCHER_PREFIX + publicId)}`;
}

/**
 * Build the address of the login that opens the invitations of a reservation afterwards.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 *
 * Return :
 * The address (string)
 */
export function invitationLoginPath(publicId: string): string {
  return `/mes-reservations?suite=${encodeURIComponent(INVITATION_PREFIX + publicId)}`;
}
