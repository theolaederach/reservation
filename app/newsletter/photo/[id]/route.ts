import { isPublicId } from "@/lib/booking/reservations";
import { getPool } from "@/lib/db/pool";
import { logger } from "@/lib/logger";
import { getNewsletterPhoto } from "@/lib/newsletter/newsletters";

/**
 * Serve the photo of a newsletter to mail apps.
 *
 * Args :
 * request (Request): unused.
 * params (Promise): identifier of the photo.
 *
 * Return :
 * The JPEG image (Promise<Response>)
 */
export async function GET(request: Request, { params }: RouteContext<"/newsletter/photo/[id]">): Promise<Response> {
  const { id } = await params;
  if (!isPublicId(id)) return new Response(null, { status: 404 });
  try {
    const photo: Buffer | null = await getNewsletterPhoto(getPool(), id);
    if (!photo) return new Response(null, { status: 404 });
    // A changed photo gets a new address, so this one never changes
    return new Response(new Uint8Array(photo), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=31536000, immutable" },
    });
  } catch (error) {
    logger.error("Newsletter photo could not be read", { error });
    return new Response(null, { status: 500 });
  }
}
