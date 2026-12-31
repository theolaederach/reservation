import path from "node:path";
import QRCode from "qrcode";
import sharp from "sharp";
import { FARM } from "./farm.ts";
import { toPrintable } from "./pdf.ts";
import type { FontName, PdfDocument as Document, PdfImage } from "./pdf.ts";
import { WAVE, WAVE_PATHS } from "./wave.ts";

export type Box = { x: number; y: number; width: number; height: number };
export type TextStyle = { font: FontName; size: number; minSize?: number; color?: string; align?: "left" | "center" };

export const COLORS = { meadow: "#a3d252", sun: "#f0f213", bark: "#503d42", barkDark: "#3c2e32", forest: "#526929", test: "#991b1b" } as const;

// Every size is in points. The page is a landscape A4 sheet of 842 x 595
const PAGE = { width: 841.89, height: 595.28 } as const;
const BAR: Box = { x: 33, y: 27, width: 776, height: 66 };
export const CARD: Box = { x: 33, y: 114, width: 776, height: 448 };
// Height of the wave at the bottom of the card, under the QR code
const WAVE_HEIGHT = 125;
export const STUB_WIDTH = 225;
export const PHOTO_SIZE = 165;
const PHOTO_PIXELS = 700;
const QR_SIZE = 132;

/**
 * Write a text inside a box. It shrinks when it is too long, and is cut as a last resort.
 *
 * Args :
 * doc (Document): PDF being written.
 * text (string): text to write.
 * box (Box): available space.
 * style (TextStyle): font, sizes, colour and alignment.
 *
 * Return :
 * The vertical position under the text (number)
 */
export function writeText(doc: Document, text: string, box: Box, style: TextStyle): number {
  const { font, size, minSize = size, color = "#000000", align = "left" } = style;
  const content: string = toPrintable(text);
  if (!content) return box.y;
  const options = { width: box.width, align, lineGap: size * 0.2 };
  const fits = (): boolean =>
    doc.heightOfString(content, options) <= box.height &&
    // A word wider than the box would be broken in the middle
    content.split(/\s+/).every((word) => doc.widthOfString(word) <= box.width);
  let current: number = size;
  doc.font(font).fontSize(current);
  while (!fits() && current > minSize) {
    current = Math.max(minSize, current - 0.5);
    doc.fontSize(current);
  }
  const height: number = Math.min(box.height, doc.heightOfString(content, options));
  doc.fillColor(color).text(content, box.x, box.y, { ...options, height: box.height, ellipsis: true });
  return box.y + height;
}

/**
 * Draw what both sides share: green page, brown bar with the logo, and white ticket with its wave and stub.
 *
 * Args :
 * doc (Document): PDF being written.
 * stubX (number): horizontal position of the dashed line.
 *
 * Return :
 * Nothing (void)
 */
export function drawTicket(doc: Document, stubX: number): void {
  doc.rect(0, 0, PAGE.width, PAGE.height).fill(COLORS.meadow);
  doc.roundedRect(BAR.x, BAR.y, BAR.width, BAR.height, 8).fill(COLORS.bark);
  doc.roundedRect(BAR.x + 21, BAR.y + 10, 126, 46, 4).fill("#ffffff");
  doc.image(path.join(process.cwd(), "assets/vouchers/logo.png"), BAR.x + 25, BAR.y + 13, { fit: [118, 40], align: "center", valign: "center" });
  doc.font("bold").fontSize(12).fillColor("#ffffff")
    .text(new URL(FARM.website).hostname.replace("www.", "").toUpperCase(), BAR.x + 300, BAR.y + 26, {
      width: BAR.width - 321, align: "right", characterSpacing: 1.5, link: FARM.website,
    });

  doc.roundedRect(CARD.x, CARD.y, CARD.width, CARD.height, 10).fill("#ffffff");
  // The wave is stretched to the card, and cut at its round corners
  doc.save().roundedRect(CARD.x, CARD.y, CARD.width, CARD.height, 10).clip()
    .translate(CARD.x, CARD.y + CARD.height - WAVE_HEIGHT).scale(CARD.width / WAVE.width, WAVE_HEIGHT / WAVE.height);
  doc.path(WAVE_PATHS.sun).fill(COLORS.sun);
  doc.path(WAVE_PATHS.line).fill("#ffffff");
  doc.path(WAVE_PATHS.meadow).fill(COLORS.meadow);
  doc.restore();
  // Hide the thin white line left between the green of the wave and the green of the page
  doc.roundedRect(CARD.x, CARD.y, CARD.width, CARD.height, 10).lineWidth(1.5).stroke(COLORS.meadow);
  doc.moveTo(stubX, CARD.y + 18).lineTo(stubX, CARD.y + CARD.height - 18).lineWidth(2).dash(6, { space: 5 }).stroke(COLORS.bark).undash();
  // Notches of a ticket
  for (const y of [CARD.y, CARD.y + CARD.height]) doc.circle(stubX, y, 13).fill(COLORS.meadow);
}

/**
 * Draw a photo in a circle.
 *
 * Args :
 * doc (Document): PDF being written.
 * photo (Buffer | PdfImage): JPEG photo, already square.
 * x (number): left side of the circle.
 * y (number): top of the circle.
 *
 * Return :
 * Nothing (void)
 */
export function drawPhoto(doc: Document, photo: Buffer | PdfImage, x: number, y: number): void {
  const radius: number = PHOTO_SIZE / 2;
  doc.save().circle(x + radius, y + radius, radius).clip().image(photo as Buffer, x, y, { width: PHOTO_SIZE }).restore();
}

/**
 * Draw a QR code in the middle of the stub, which also opens its address when clicked.
 *
 * Args :
 * doc (Document): PDF being written.
 * url (string): address to open.
 * stubX (number): horizontal position of the dashed line.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function drawQrCode(doc: Document, url: string, stubX: number): Promise<void> {
  const qrCode: Buffer = await QRCode.toBuffer(url, { margin: 0, width: 660, color: { dark: COLORS.barkDark, light: "#ffffff" } });
  doc.image(qrCode, stubX + (STUB_WIDTH - QR_SIZE) / 2, 242, { width: QR_SIZE, link: url });
}

/**
 * Prepare a photo for the circle. The PDF only accepts JPEG and PNG, and a phone photo may need its rotation applied.
 *
 * Args :
 * photo (Buffer): photo in any usual format.
 *
 * Return :
 * A square JPEG photo (Promise<Buffer>)
 */
export async function toSquarePhoto(photo: Buffer): Promise<Buffer> {
  return sharp(photo).rotate().resize(PHOTO_PIXELS, PHOTO_PIXELS, { fit: "cover" })
    .flatten({ background: "#ffffff" }).jpeg({ quality: 85 }).toBuffer();
}
