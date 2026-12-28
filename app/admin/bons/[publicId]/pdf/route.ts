import { requireAdmin } from "@/lib/admin-session";
import { isPublicId } from "@/lib/booking/reservations";
import { getPool } from "@/lib/db/pool";
import { getVoucher } from "@/lib/vouchers/lookup";
import type { Voucher } from "@/lib/vouchers/lookup";
import { respondWithVoucherPdf } from "@/lib/vouchers/printable";

/**
 * Give the admin any paid voucher to print.
 *
 * Args :
 * request (Request): unused.
 * params (Promise): public identifier of the voucher.
 *
 * Return :
 * The PDF file (Promise<Response>)
 */
export async function GET(request: Request, { params }: RouteContext<"/admin/bons/[publicId]/pdf">): Promise<Response> {
  await requireAdmin();
  const { publicId } = await params;
  const voucher: Voucher | null = isPublicId(publicId) ? await getVoucher(getPool(), publicId) : null;
  if (voucher?.status !== "active") return new Response("Bon introuvable.", { status: 404 });
  return respondWithVoucherPdf(getPool(), voucher);
}
