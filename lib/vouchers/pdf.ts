import { appUrl } from "../app-url.ts";
import { farmToday } from "../booking/time.ts";
import { FARM } from "../farm.ts";
import { drawFarmSide } from "../farm-sheet.ts";
import type { FarmSideTexts } from "../farm-sheet.ts";
import { formatDate, formatDuration, formatPrice } from "../format.ts";
import { describeParty } from "../mail/reservation.ts";
import { openPdf, toPrintable } from "../pdf.ts";
import type { PdfDocument as Document } from "../pdf.ts";
import { CARD, COLORS, drawPhoto, drawQrCode, drawTicket, PHOTO_SIZE, STUB_WIDTH, toSquarePhoto, writeText } from "../ticket-sheet.ts";
import type { Box, TextStyle } from "../ticket-sheet.ts";
import type { Voucher } from "./lookup.ts";

const MAX_MESSAGE_LINES = 6;
const FARM_SIDE: FarmSideTexts = {
  contact: "CONTACT", farm: "À LA FERME", activities: ["Visites de la ferme", "Promenades à poney", "Anniversaires"],
  map: "Venir à la ferme", website: `Réservation en ligne : ${new URL(FARM.website).hostname}`,
};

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
  if (photo) drawPhoto(doc, photo, left, top);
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
  writeText(doc, "CODE DU BON", { ...stub, y: 172 }, { font: "bold", size: 9, color: COLORS.bark, align: "center" });
  writeText(doc, voucher.code ?? "", { ...stub, y: 190 }, { font: "bold", size: 19, minSize: 12, color: COLORS.barkDark, align: "center" });
  await drawQrCode(doc, scanUrl, stubX);
  writeText(doc, "Scannez, ou saisissez le code sur", { ...stub, y: 392 }, { ...small, align: "center" });
  writeText(doc, url.replace(/^https?:\/\//, ""), { ...stub, y: 410 }, { font: "bold", size: 10, minSize: 6, align: "center" });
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
  const square: Buffer | null = photo && await toSquarePhoto(photo);
  const { doc, file } = openPdf({
    size: "A4", layout: "landscape", info: { Title: `Bon cadeau - ${FARM.name}`, Author: FARM.name },
  });
  doc.addPage();
  await drawFront(doc, voucher, square);
  doc.addPage();
  drawFarmSide(doc, FARM_SIDE);
  doc.end();
  return file;
}
