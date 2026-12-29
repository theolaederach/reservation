import path from "node:path";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import sharp from "sharp";
import { appUrl } from "../app-url.ts";
import { farmToday } from "../booking/time.ts";
import { FARM } from "../farm.ts";
import { formatDate, formatDuration, formatPrice } from "../format.ts";
import { describeParty } from "../mail/reservation.ts";
import { WAVE, WAVE_PATHS } from "../wave.ts";
import type { Voucher } from "./lookup.ts";

type Document = InstanceType<typeof PDFDocument>;
type FontName = "title" | "titleBold" | "text" | "bold" | "italic";
type Box = { x: number; y: number; width: number; height: number };
type TextStyle = { font: FontName; size: number; minSize?: number; color?: string; align?: "left" | "center" };
type Point = [number, number];

const COLORS = { meadow: "#a3d252", sun: "#f0f213", bark: "#503d42", barkDark: "#3c2e32", forest: "#526929", test: "#991b1b" } as const;

const FONT_FILES: Record<FontName, string> = {
  title: "mulish/files/mulish-latin-400-normal.woff",
  titleBold: "mulish/files/mulish-latin-700-normal.woff",
  text: "inter/files/inter-latin-400-normal.woff",
  bold: "inter/files/inter-latin-700-normal.woff",
  italic: "inter/files/inter-latin-400-italic.woff",
};

// Every size is in points. The page is a landscape A4 sheet of 842 x 595
const PAGE = { width: 841.89, height: 595.28 } as const;
const BAR: Box = { x: 33, y: 27, width: 776, height: 66 };
const CARD: Box = { x: 33, y: 114, width: 776, height: 448 };
// Height of the wave at the bottom of the card, under the QR code
const WAVE_HEIGHT = 125;
const STUB_WIDTH = 225;
const PHOTO_SIZE = 165;
const PHOTO_PIXELS = 700;
const MAX_MESSAGE_LINES = 6;

// Roads around the farm, drawn from the farm's own map. Not to scale
const ROADS: Point[][] = [
  [[45, 412], [95, 400], [160, 375], [205, 338], [270, 333], [300, 310], [335, 278], [370, 262], [440, 240], [470, 205], [500, 170], [570, 168], [630, 184], [695, 184]],
  [[66, 680], [115, 645], [145, 590], [170, 540], [205, 500], [235, 452], [270, 410], [290, 370], [340, 300], [380, 287]],
  [[370, 262], [380, 287], [415, 310], [435, 335], [475, 360]],
];
const TOWNS: { name: string; distance: string; at: Point; label: Point; align: "left" | "right" }[] = [
  { name: "Berne", distance: "42 km", at: [695, 184], label: [685, 125], align: "right" },
  { name: "Morat", distance: "12 km", at: [470, 205], label: [452, 150], align: "right" },
  { name: "Avenches", distance: "3 km", at: [370, 262], label: [350, 205], align: "right" },
  { name: "Fribourg", distance: "15 km", at: [475, 360], label: [495, 342], align: "left" },
  { name: "Payerne", distance: "10 km", at: [270, 333], label: [262, 270], align: "right" },
  { name: "Estavayer-le-Lac", distance: "20 km", at: [205, 338], label: [190, 280], align: "right" },
  { name: "Yverdon-les-Bains", distance: "40 km", at: [45, 412], label: [45, 432], align: "left" },
  { name: "Moudon", distance: "30 km", at: [170, 540], label: [195, 535], align: "left" },
  { name: "Lausanne", distance: "70 km", at: [66, 680], label: [130, 655], align: "left" },
];
const FARM_POINT: Point = [380, 287];

/**
 * Keep the characters that the embedded fonts can draw. Others lose their accent or disappear, such as emojis.
 *
 * Args :
 * text (string): any text.
 *
 * Return :
 * The printable text (string)
 */
export function toPrintable(text: string): string {
  const unsupported = /[^\n\u0020-\u007e\u00a0-\u00ff\u0152\u0153\u2010-\u2027\u202f-\u205e\u20ac]/gu;
  return text
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, " ")
    .replace(unsupported, (character) => character.normalize("NFD").replace(unsupported, ""))
    .replace(/ {2,}/g, " ")
    .trim();
}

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
function writeText(doc: Document, text: string, box: Box, style: TextStyle): number {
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
function drawTicket(doc: Document, stubX: number): void {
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
 * Draw the side with the present and its code.
 *
 * Args :
 * doc (Document): PDF being written.
 * voucher (Voucher): paid voucher.
 * photo (Buffer | null): JPEG photo, already square.
 *
 * Return :
 * Nothing (Promise<void>)
 */
async function drawFront(doc: Document, voucher: Voucher, photo: Buffer | null): Promise<void> {
  const { activity, party, durationMinutes, expiresOn } = voucher;
  const stubX: number = CARD.x + CARD.width - STUB_WIDTH;
  const left: number = CARD.x + 33;
  const width: number = stubX - left - 28;
  drawTicket(doc, stubX);

  writeText(doc, "Bon cadeau", { x: left, y: 134, width, height: 70 }, { font: "title", size: 50, color: COLORS.barkDark });
  if (voucher.isTest) {
    writeText(doc, "BON DE TEST", { x: left + 300, y: 160, width: width - 300, height: 24 }, { font: "bold", size: 16, color: COLORS.test });
  }

  const top = 218;
  if (photo) {
    const radius: number = PHOTO_SIZE / 2;
    doc.save().circle(left + radius, top + radius, radius).clip().image(photo, left, top, { width: PHOTO_SIZE }).restore();
  }
  const textX: number = photo ? left + PHOTO_SIZE + 24 : left;
  const textWidth: number = width - (textX - left);
  const isActivity: boolean = activity !== null && party !== null && durationMinutes !== null;
  const title: string = isActivity ? activity!.title : `Réduction de ${formatPrice(voucher.valueCents)}`;
  const details: string = isActivity ? `${formatDuration(durationMinutes!)} · ${describeParty(party!)}` : "À valoir sur une activité à la ferme";
  let y: number = writeText(doc, title, { x: textX, y: top, width: textWidth, height: 64 }, { font: "titleBold", size: 25, minSize: 14, color: COLORS.barkDark });
  y = writeText(doc, details, { x: textX, y: y + 6, width: textWidth, height: 34 }, { font: "bold", size: 12, minSize: 9 });
  writeText(doc, activity?.summary ?? "", { x: textX, y: y + 6, width: textWidth, height: top + PHOTO_SIZE - y - 6 }, { font: "text", size: 12, minSize: 8 });

  // Many short lines would not fit, so they follow each other instead
  const lines: string[] = toPrintable(voucher.recipientMessage).split(/\s*\n\s*/);
  writeText(doc, lines.join(lines.length > MAX_MESSAGE_LINES ? " " : "\n"), { x: left, y: 398, width, height: 94 }, { font: "italic", size: 14, minSize: 7.5 });

  const small: TextStyle = { font: "text", size: 10 };
  writeText(doc, "Prendre de bonnes chaussures et une tenue adaptée à la météo.", { x: left, y: 506, width, height: 16 }, small);
  const dates: string[] = [`Émis le ${formatDate(farmToday(voucher.createdAt))}`];
  if (expiresOn) dates.push(`Valable jusqu'au ${formatDate(expiresOn)}`);
  writeText(doc, dates.join(" · "), { x: left, y: 524, width, height: 16 }, { font: "bold", size: 10, minSize: 8 });

  const stub: Box = { x: stubX + 14, y: 0, width: STUB_WIDTH - 28, height: 30 };
  const url: string = appUrl("/bons");
  // After "#", the code stays in the browser and never reaches the logs of the server
  const scanUrl = `${url}#code=${voucher.code ?? ""}`;
  const qrSize = 132;
  const qrCode: Buffer = await QRCode.toBuffer(scanUrl, { margin: 0, width: 660, color: { dark: COLORS.barkDark, light: "#ffffff" } });
  writeText(doc, "CODE DU BON", { ...stub, y: 172 }, { font: "bold", size: 9, color: COLORS.bark, align: "center" });
  writeText(doc, voucher.code ?? "", { ...stub, y: 190 }, { font: "bold", size: 19, minSize: 12, color: COLORS.barkDark, align: "center" });
  doc.image(qrCode, stubX + (STUB_WIDTH - qrSize) / 2, 242, { width: qrSize, link: scanUrl });
  writeText(doc, "Scannez, ou saisissez le code sur", { ...stub, y: 392 }, { ...small, align: "center" });
  writeText(doc, url.replace(/^https?:\/\//, ""), { ...stub, y: 410 }, { font: "bold", size: 10, minSize: 6, align: "center" });
}

/**
 * Draw the roads that lead to the farm.
 *
 * Args :
 * doc (Document): PDF being written.
 * box (Box): available space.
 *
 * Return :
 * Nothing (void)
 */
function drawMap(doc: Document, box: Box): void {
  const place = ([x, y]: Point): Point => [box.x + ((x - 40) * box.width) / 670, box.y + ((y - 120) * box.height) / 580];
  for (const road of ROADS) {
    road.map(place).forEach(([x, y], index) => (index === 0 ? doc.moveTo(x, y) : doc.lineTo(x, y)));
    doc.lineWidth(3.5).lineJoin("round").lineCap("round").stroke(COLORS.meadow);
  }
  for (const { name, distance, at, label, align } of TOWNS) {
    doc.circle(...place(at), 3.5).fill(COLORS.bark);
    const [x, y] = place(label);
    const options = { width: 130, align, lineBreak: false } as const;
    const labelX: number = align === "right" ? x - 130 : x;
    doc.font("bold").fontSize(9).fillColor(COLORS.barkDark).text(name, labelX, y, options);
    doc.font("text").fontSize(8.5).fillColor("#000000").text(distance, labelX, y + 11, options);
  }
  const [farmX, farmY] = place(FARM_POINT);
  doc.circle(farmX, farmY, 7).fill(COLORS.test);
  doc.circle(farmX, farmY, 2.5).fill("#ffffff");
  doc.font("bold").fontSize(11).fillColor(COLORS.test).text(FARM.name, farmX + 14, farmY - 10, { width: 140, lineBreak: false });
}

/**
 * Draw the side with the farm: contact details, activities and way there.
 *
 * Args :
 * doc (Document): PDF being written.
 *
 * Return :
 * Nothing (void)
 */
function drawBack(doc: Document): void {
  // The stub is mirrored, so both sides match on a sheet flipped on its short edge
  const stubX: number = CARD.x + STUB_WIDTH;
  drawTicket(doc, stubX);

  const stub: Box = { x: CARD.x + 26, y: 0, width: STUB_WIDTH - 46, height: 40 };
  const label: TextStyle = { font: "bold", size: 9, color: COLORS.bark };
  const text: TextStyle = { font: "text", size: 11.5, minSize: 8 };
  writeText(doc, "CONTACT", { ...stub, y: 172 }, label);
  writeText(doc, FARM.owner, { ...stub, y: 190 }, { ...text, font: "bold", size: 13 });
  writeText(doc, `${FARM.street}\n${FARM.city}`, { ...stub, y: 212 }, text);
  writeText(doc, FARM.phone, { ...stub, y: 256 }, { ...text, font: "bold" });
  writeText(doc, FARM.email, { ...stub, y: 275 }, text);
  writeText(doc, "À LA FERME", { ...stub, y: 336 }, label);
  ["Visites de la ferme", "Promenades à poney", "Anniversaires"].forEach((name, index) =>
    writeText(doc, name, { ...stub, y: 354 + index * 24 }, { font: "titleBold", size: 15, minSize: 10, color: COLORS.forest }));

  const left: number = stubX + 32;
  const width: number = CARD.x + CARD.width - left - 28;
  writeText(doc, "Venir à la ferme", { x: left, y: 134, width, height: 54 }, { font: "title", size: 36, color: COLORS.barkDark });
  drawMap(doc, { x: left, y: 190, width, height: 310 });
  writeText(doc, `Réservation en ligne : ${new URL(FARM.website).hostname}`, { x: left, y: 524, width, height: 18 }, { font: "bold", size: 11 });
}

/**
 * Create the voucher to print: a landscape A4 sheet with two sides.
 *
 * Args :
 * voucher (Voucher): paid voucher.
 * photo (Buffer | null): photo to show in the circle, in any usual format.
 *
 * Return :
 * The PDF file (Promise<Buffer>)
 */
export async function buildVoucherPdf(voucher: Voucher, photo: Buffer | null): Promise<Buffer> {
  // The PDF only accepts JPEG and PNG, and a phone photo may need its rotation applied
  const square: Buffer | null = photo && await sharp(photo).rotate().resize(PHOTO_PIXELS, PHOTO_PIXELS, { fit: "cover" })
    .flatten({ background: "#ffffff" }).jpeg({ quality: 85 }).toBuffer();
  const doc: Document = new PDFDocument({
    size: "A4", layout: "landscape", margin: 0, autoFirstPage: false, lang: "fr-CH",
    info: { Title: `Bon cadeau - ${FARM.name}`, Author: FARM.name },
  });
  const chunks: Buffer[] = [];
  const file: Promise<Buffer> = new Promise((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  for (const [name, fontPath] of Object.entries(FONT_FILES)) {
    doc.registerFont(name, path.join(process.cwd(), "node_modules/@fontsource", fontPath));
  }
  doc.addPage();
  await drawFront(doc, voucher, square);
  doc.addPage();
  drawBack(doc);
  doc.end();
  return file;
}
