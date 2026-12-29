import { redirect } from "next/navigation";
import type { Customer } from "@/lib/auth/sessions";
import { isPublicId } from "@/lib/booking/reservations";
import { getPool } from "@/lib/db/pool";
import { voucherLoginPath } from "@/lib/next-path";
import { getCurrentCustomer } from "@/lib/session-cookie";
import { getVoucher } from "@/lib/vouchers/lookup";
import type { Voucher } from "@/lib/vouchers/lookup";
import { respondWithVoucherPdf } from "@/lib/vouchers/printable";

/**
 * Give a customer their voucher to print.
 *
 * Args :
 * request (Request): unused.
 * params (Promise): public identifier of the voucher.
 *
 * Return :
 * The PDF file (Promise<Response>)
 */
export async function GET(request: Request, { params }: RouteContext<"/bons/[publicId]/pdf">): Promise<Response> {
  const { publicId } = await params;
  if (!isPublicId(publicId)) return new Response(null, { status: 404 });
  const customer: Customer | null = await getCurrentCustomer();
  if (!customer) redirect(voucherLoginPath(publicId));
  const voucher: Voucher | null = await getVoucher(getPool(), publicId);
  if (voucher?.status !== "active" || voucher.userId !== customer.id) return new Response("Bon introuvable.", { status: 404 });
  return respondWithVoucherPdf(getPool(), voucher);
}
