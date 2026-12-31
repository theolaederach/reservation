import type { Pool, RowDataPacket } from "mysql2/promise";
import sharp from "sharp";
import { loadPhoto } from "../lib/activity-photo.ts";
import { preparePhoto } from "../lib/admin/images.ts";
import { addGalleryPhoto, listLinkableOptions } from "../lib/admin/invitations.ts";
import type { LinkableOption } from "../lib/admin/invitations.ts";
import { createPool } from "../lib/db/pool.ts";
import { FARM } from "../lib/farm.ts";
import { logger } from "../lib/logger.ts";

const PONIES: string[] = ["Brossage et jeux à poney"];
const VISITS: string[] = ["Petite visite des animaux (1 h)", "Visite complète de la ferme (2 h)"];
const ALPACAS: string[] = ["Balade avec les alpagas"];

// Photos of the main site where no child can be recognised, in the order of the gallery
// The left is where the square starts, from 0 to 1, when the animal is not in the middle
const PHOTOS: { file: string; alt: string; labels: string[]; left?: number }[] = [
  { file: "lapin-3.jpg", alt: "Lapin gris dans les bras d'un enfant", labels: VISITS },
  { file: "img_20250909_1723401-1.jpg", alt: "Enfant qui prépare un cheval", labels: PONIES },
  { file: "img_3559-2.jpg", alt: "Alpaga blanc au licol rouge", labels: ALPACAS, left: 0.35 },
  { file: "poules.jpg", alt: "Poules rousses qui mangent dans la main", labels: VISITS },
  { file: "img_20210507_172610_9-1.jpg", alt: "Jeu de pêche avec les ânes", labels: PONIES, left: 0 },
  { file: "img_20240715_154051_021-2.jpg", alt: "Enfants autour des tortues", labels: VISITS },
  { file: "img_3496.jpg", alt: "Cochons au repas", labels: VISITS },
  { file: "img_3580-3.jpg", alt: "Vache curieuse", labels: VISITS },
  { file: "img_20260424_140637-1.jpg", alt: "Colombe et graines", labels: VISITS, left: 0 },
  { file: "img_20250510_125700.jpg", alt: "Table de fête à la ferme", labels: [] },
];

/**
 * Cut a square in a landscape photo.
 *
 * Args :
 * photo (Buffer): photo in any usual format.
 * left (number): start of the square, 0 for the left edge and 1 for the furthest right.
 *
 * Return :
 * The square photo (Promise<Buffer>)
 */
async function cropSquare(photo: Buffer, left: number): Promise<Buffer> {
  const { data, info } = await sharp(photo).rotate().toBuffer({ resolveWithObject: true });
  const side: number = Math.min(info.width, info.height);
  return sharp(data).extract({ left: Math.round((info.width - side) * left), top: 0, width: side, height: side }).toBuffer();
}

/**
 * Copy the starting photos of the main site into an empty gallery.
 *
 * Args :
 * pool (Pool): database pool.
 *
 * Return :
 * The number of added photos (Promise<number>)
 */
async function importPhotos(pool: Pool): Promise<number> {
  const [rows] = await pool.query<RowDataPacket[]>("SELECT COUNT(*) AS total FROM invitation_photos");
  if (rows[0].total > 0) return 0;
  // Everything is downloaded first, so a problem with the main site leaves the gallery empty
  const images: Buffer[] = await Promise.all(PHOTOS.map(async ({ file, left }) => {
    const photo: Buffer | null = await loadPhoto(pool, `${FARM.website}/data/files/${file}`);
    if (!photo) throw new Error(`Photo ${file} is missing`);
    return preparePhoto(left === undefined ? photo : await cropSquare(photo, left));
  }));
  const options: LinkableOption[] = await listLinkableOptions(pool);
  for (const [index, { file, alt, labels }] of PHOTOS.entries()) {
    const optionIds: number[] = options.filter((option) => labels.includes(option.label)).map((option) => option.id);
    if (optionIds.length < labels.length) logger.warn("Some choices were renamed, link this photo in the panel", { file });
    await addGalleryPhoto(pool, images[index], { alt, position: index + 1, optionIds });
  }
  return PHOTOS.length;
}

const url: string | undefined = process.env.DATABASE_URL;
if (!url) {
  logger.error("DATABASE_URL is not set");
  process.exitCode = 1;
} else {
  const pool: Pool = createPool(url);
  try {
    logger.info("Invitation photos imported", { added: await importPhotos(pool) });
  } catch (error) {
    logger.error("Invitation photos could not be imported", { error });
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
