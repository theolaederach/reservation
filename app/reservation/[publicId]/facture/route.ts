import { redirect } from "next/navigation";
import { isPublicId } from "@/lib/booking/reservations";
import type { Reservation } from "@/lib/booking/reservations";
import { getPool } from "@/lib/db/pool";
import { getInvoice } from "@/lib/invoices/invoices";
import type { Invoice } from "@/lib/invoices/invoices";
import { respondWithInvoicePdf } from "@/lib/invoices/mails";
import { getOwnedReservation } from "@/lib/owned-reservation";
import { getCurrentCustomer } from "@/lib/session-cookie";

/**
 * Give a customer the invoice of their reservation.
 *
 * Args :
 * request (Request): unused.
 * params (Promise): public identifier of the reservation.
 *
 * Return :
 * The PDF file (Promise<Response>)
 */
export async function GET(request: Request, { params }: RouteContext<"/reservation/[publicId]/facture">): Promise<Response> {
  const { publicId } = await params;
  if (!isPublicId(publicId)) return new Response(null, { status: 404 });
  if (!(await getCurrentCustomer())) redirect(`/mes-reservations?suite=${publicId}`);
  const reservation: Reservation | null = await getOwnedReservation(publicId);
  const invoice: Invoice | null = reservation && await getInvoice(getPool(), reservation.id);
  if (!invoice) return new Response("Facture introuvable.", { status: 404 });
  return respondWithInvoicePdf(invoice);
}
