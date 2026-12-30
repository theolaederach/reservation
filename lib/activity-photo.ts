import { getPhoto } from "./admin/activities.ts";
import type { Queryable } from "./booking/calendar.ts";
import { FARM } from "./farm.ts";

const PHOTO_PREFIX = "/photos/";
const PHOTO_TIMEOUT_MS = 5000;

/**
 * Load a photo from the database or from the farm's main site.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * address (string | null): address of the photo.
 *
 * Return :
 * The image, or null when it is missing (Promise<Buffer | null>)
 */
export async function loadPhoto(db: Queryable, address: string | null): Promise<Buffer | null> {
  if (address?.startsWith(PHOTO_PREFIX)) return getPhoto(db, address.slice(PHOTO_PREFIX.length));
  // Starting photos are on the farm's main site, no other site is contacted
  if (!address?.startsWith(`${FARM.website}/`)) return null;
  const response: Response = await fetch(address, { signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`Photo answered with status ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}
