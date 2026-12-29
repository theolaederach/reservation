import { getPhoto } from "../admin/activities.ts";
import type { Queryable } from "../booking/calendar.ts";
import { FARM } from "../farm.ts";
import { logger } from "../logger.ts";
import type { Voucher } from "./lookup.ts";
import { buildVoucherPdf } from "./pdf.ts";

const PHOTO_PREFIX = "/photos/";
const PHOTO_TIMEOUT_MS = 5000;

/**
 * Load the photo of the activity, or a general one of the farm for a discount.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * voucher (Voucher): voucher to illustrate.
 *
 * Return :
 * The image, or null when it is missing (Promise<Buffer | null>)
 */
async function loadPhoto(db: Queryable, voucher: Voucher): Promise<Buffer | null> {
  const address: string | null = voucher.activity ? voucher.activity.photoUrl : FARM.coverUrl;
  if (address?.startsWith(PHOTO_PREFIX)) return getPhoto(db, address.slice(PHOTO_PREFIX.length));
  // Starting photos are on the farm's main site, no other site is contacted
  if (!address?.startsWith(`${FARM.website}/`)) return null;
  const response: Response = await fetch(address, { signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`Photo answered with status ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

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
    const photo: Buffer | null = await loadPhoto(db, voucher);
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
