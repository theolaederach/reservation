import { getPhoto } from "@/lib/admin/activities";
import { isPublicId } from "@/lib/booking/reservations";
import { getPool } from "@/lib/db/pool";
import { logger } from "@/lib/logger";

/**
 * Serve a photo uploaded in the admin panel.
 *
 * Args :
 * request (Request): unused.
 * params (Promise): identifier of the photo.
 *
 * Return :
 * The WebP image (Promise<Response>)
 */
export async function GET(request: Request, { params }: RouteContext<"/photos/[id]">): Promise<Response> {
  const { id } = await params;
  if (!isPublicId(id)) return new Response(null, { status: 404 });
  try {
    const photo: Buffer | null = await getPhoto(getPool(), id);
    if (!photo) return new Response(null, { status: 404 });
    // A changed photo gets a new address, so this one never changes
    return new Response(new Uint8Array(photo), {
      headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable" },
    });
  } catch (error) {
    logger.error("Photo could not be read", { error });
    return new Response(null, { status: 500 });
  }
}
