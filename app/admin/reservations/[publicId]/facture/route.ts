import { requireAdmin } from "@/lib/admin-session";
import { getReservation, isPublicId } from "@/lib/booking/reservations";
import type { Reservation } from "@/lib/booking/reservations";
import { getPool } from "@/lib/db/pool";
import { getInvoice } from "@/lib/invoices/invoices";
import type { Invoice } from "@/lib/invoices/invoices";
import { respondWithInvoicePdf } from "@/lib/invoices/mails";

/**
 * Give the admin the invoice of any reservation.
 *
 * Args :
 * request (Request): unused.
 * params (Promise): public identifier of the reservation.
 *
 * Return :
 * The PDF file (Promise<Response>)
 */
export async function GET(request: Request, { params }: RouteContext<"/admin/reservations/[publicId]/facture">): Promise<Response> {
  await requireAdmin();
  const { publicId } = await params;
  const reservation: Reservation | null = isPublicId(publicId) ? await getReservation(getPool(), publicId) : null;
  const invoice: Invoice | null = reservation && await getInvoice(getPool(), reservation.id);
  if (!invoice) return new Response("Facture introuvable.", { status: 404 });
  return respondWithInvoicePdf(invoice);
}
