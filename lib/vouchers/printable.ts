import { loadPhoto } from "../activity-photo.ts";
import type { Queryable } from "../booking/calendar.ts";
import { FARM } from "../farm.ts";
import { logger } from "../logger.ts";
import type { Voucher } from "./lookup.ts";
import { buildVoucherPdf } from "./pdf.ts";

/**
 * Create the PDF of a voucher with its photo. A photo problem gives a voucher without photo.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * voucher (Voucher): paid voucher.
 *
 * Return :
 * The PDF file (Promise<Buffer>)
 */
export async function createVoucherPdf(db: Queryable, voucher: Voucher): Promise<Buffer> {
  try {
    // A discount has no activity, so it shows a general photo of the farm
    const photo: Buffer | null = await loadPhoto(db, voucher.activity ? voucher.activity.photoUrl : FARM.coverUrl);
    if (photo) return await buildVoucherPdf(voucher, photo);
  } catch (error) {
    logger.warn("Voucher photo could not be used", { error, publicId: voucher.publicId });
  }
  return buildVoucherPdf(voucher, null);
}

/**
 * Send a voucher to the browser, which shows it instead of saving it.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * voucher (Voucher): paid voucher, already checked against the visitor's rights.
 *
 * Return :
 * The PDF, or an error page (Promise<Response>)
 */
export async function respondWithVoucherPdf(db: Queryable, voucher: Voucher): Promise<Response> {
  try {
    return new Response(new Uint8Array(await createVoucherPdf(db, voucher)), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="bon-ferme-les-biolles.pdf"',
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    logger.error("Voucher PDF could not be created", { error, publicId: voucher.publicId });
    return new Response("Le bon n'a pas pu être créé. Réessayez dans quelques instants.", { status: 500 });
  }
}
