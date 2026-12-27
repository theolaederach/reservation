import sharp from "sharp";
import { AdminError } from "./forms.ts";

export const MAX_PHOTO_BYTES = 10_000_000;
const MAX_SIDE = 1600;

/**
 * Prepare an uploaded photo: check it, straighten it, shrink it and convert it.
 *
 * The conversion also removes hidden details, such as the place where a phone took the photo.
 *
 * Args :
 * file (Uint8Array): content of the uploaded file.
 * format (string): "webp" for the site, "jpeg" for emails, because some mail apps cannot show WebP.
 *
 * Return :
 * The converted image (Promise<Buffer>)
 */
export async function preparePhoto(file: Uint8Array, format: "webp" | "jpeg" = "webp"): Promise<Buffer> {
  if (file.byteLength > MAX_PHOTO_BYTES) throw new AdminError("La photo dépasse 10 Mo.");
  try {
    const image = sharp(file, { limitInputPixels: 110_000_000 });
    const { format: sourceFormat } = await image.metadata();
    if (!["jpeg", "png", "webp"].includes(sourceFormat)) throw new Error(`Unsupported format: ${sourceFormat}`);
    const resized = image.rotate().resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true });
    // JPEG has no transparency, which would become black
    const converted = format === "jpeg" ? resized.flatten({ background: "#ffffff" }).jpeg({ quality: 82 }) : resized.webp({ quality: 82 });
    return await converted.toBuffer();
  } catch {
    throw new AdminError("Ce fichier n'est pas une photo lisible. Utilisez un fichier JPEG, PNG ou WebP.");
  }
}
