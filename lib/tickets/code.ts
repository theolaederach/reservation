import { appUrl } from "../app-url.ts";
import { isInvoiced } from "../booking/groups.ts";
import { isPublicId } from "../booking/reservations.ts";
import type { Reservation } from "../booking/reservations.ts";

export type ScannedCode = { kind: "reservation"; publicId: string } | { kind: "voucher" } | { kind: "unknown" };

/**
 * Tell whether a reservation has a ticket. Schools and childcare groups have an invoice instead.
 *
 * Args :
 * reservation (object): status and customers of the reservation.
 *
 * Return :
 * True when a ticket exists (boolean)
 */
export function hasTicket({ status, audience }: Pick<Reservation, "status" | "audience">): boolean {
  return status === "confirmed" && !isInvoiced(audience);
}

/**
 * Build the address written in the QR code of a ticket. It opens the customer's own page, behind their login.
 *
 * Args :
 * publicId (string): public identifier of the reservation, random so nobody can guess it.
 *
 * Return :
 * The address (string)
 */
export function getTicketUrl(publicId: string): string {
  return appUrl(`/reservation/${publicId}`);
}

/**
 * Recognise the text read in a QR code. The site's own address is not compared: only the database knows real tickets.
 *
 * Args :
 * text (string): text to read, which may come from any QR code.
 *
 * Return :
 * The reservation, or what the code is instead (ScannedCode)
 */
export function readTicket(text: string): ScannedCode {
  if (!URL.canParse(text)) return { kind: "unknown" };
  const { pathname, hash } = new URL(text);
  if (pathname === "/bons" && hash.startsWith("#code=")) return { kind: "voucher" };
  const publicId: string = pathname.match(/^\/reservation\/([^/]+)$/)?.[1] ?? "";
  return isPublicId(publicId) ? { kind: "reservation", publicId } : { kind: "unknown" };
}
