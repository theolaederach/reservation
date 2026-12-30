import { describeParty } from "../mail/reservation.ts";
import { getDueCents } from "../booking/reservations.ts";
import { GIFTS } from "../booking/programmes.ts";
import type { Reservation } from "../booking/reservations.ts";
import { FARM } from "../farm.ts";
import { formatDate, formatPrice, formatTime } from "../format.ts";
import { openPdf } from "../pdf.ts";
import type { PdfDocument as Document } from "../pdf.ts";
import { CARD, COLORS, drawPhoto, drawQrCode, drawTicket, PHOTO_SIZE, STUB_WIDTH, toSquarePhoto, writeText } from "../ticket-sheet.ts";
import type { Box, TextStyle } from "../ticket-sheet.ts";
import { getTicketUrl } from "./code.ts";

export type TicketDetails = {
  photoUrl: string | null;
  // True when the customer still pays at the farm
  isDue: boolean;
  // True when the payment was simulated
  isTest: boolean;
};

/**
 * Describe what the customer pays, without the part covered by a voucher.
 *
 * Args :
 * reservation (Reservation): reservation of the ticket.
 * isDue (boolean): true when the customer still pays at the farm.
 *
 * Return :
 * The text, such as "Montant payé : 80 CHF" (string)
 */
function describeAmount(reservation: Reservation, isDue: boolean): string {
  const dueCents: number = getDueCents(reservation);
  if (reservation.voucher && dueCents === 0) return "Payé avec un bon";
  return `${isDue ? "À payer sur place" : "Montant payé"} : ${formatPrice(dueCents)}${reservation.voucher ? ", en plus du bon" : ""}`;
}

/**
 * Draw the only side of the ticket: the visit on the left, its QR code on the stub.
 *
 * Args :
 * doc (Document): PDF being written.
 * reservation (Reservation): confirmed reservation.
 * details (TicketDetails): state of the payment.
 * photo (Buffer | null): JPEG photo, already square.
 *
 * Return :
 * Nothing (Promise<void>)
 */
async function drawVisit(doc: Document, reservation: Reservation, details: TicketDetails, photo: Buffer | null): Promise<void> {
  const stubX: number = CARD.x + CARD.width - STUB_WIDTH;
  const left: number = CARD.x + 33;
  const width: number = stubX - left - 28;
  drawTicket(doc, stubX);

  writeText(doc, "Billet", { x: left, y: 134, width, height: 70 }, { font: "title", size: 50, color: COLORS.barkDark });
  if (details.isTest) {
    writeText(doc, "BILLET DE TEST", { x: left + 300, y: 160, width: width - 300, height: 24 }, { font: "bold", size: 16, minSize: 10, color: COLORS.test });
  }

  const top = 218;
  if (photo) drawPhoto(doc, photo, left, top);
  const textX: number = photo ? left + PHOTO_SIZE + 24 : left;
  const textWidth: number = width - (textX - left);
  let y: number = writeText(doc, reservation.title, { x: textX, y: top, width: textWidth, height: 64 }, { font: "titleBold", size: 25, minSize: 14, color: COLORS.barkDark });
  y = writeText(doc, formatDate(reservation.date), { x: textX, y: y + 8, width: textWidth, height: 22 }, { font: "bold", size: 14, minSize: 9 });
  y = writeText(doc, `${formatTime(reservation.startMinute)} à ${formatTime(reservation.endMinute)}`, { x: textX, y: y + 4, width: textWidth, height: 22 }, { font: "bold", size: 14 });
  writeText(doc, describeParty(reservation.party), { x: textX, y: y + 8, width: textWidth, height: 34 }, { font: "text", size: 12, minSize: 8 });

  const line: TextStyle = { font: "text", size: 12, minSize: 8 };
  writeText(doc, `Au nom de ${reservation.contact?.name ?? ""}`, { x: left, y: 402, width, height: 18 }, { ...line, font: "bold" });
  writeText(doc, describeAmount(reservation, details.isDue), { x: left, y: 422, width, height: 18 }, line);
  if (reservation.options.length > 0) {
    const gift: string = reservation.gift ? ` · Cadeau : ${GIFTS[reservation.gift]}` : "";
    writeText(doc, `Programme : ${reservation.options.join(", ")}${gift}`, { x: left, y: 442, width, height: 34 }, line);
  }

  const small: TextStyle = { font: "text", size: 10, minSize: 8 };
  writeText(doc, "Prendre de bonnes chaussures et une tenue adaptée à la météo.", { x: left, y: 490, width, height: 16 }, small);
  writeText(doc, `${FARM.name}, ${FARM.street}, ${FARM.cityLabel} · ${FARM.phone}`, { x: left, y: 506, width, height: 16 }, { ...small, font: "bold" });

  const stub: Box = { x: stubX + 14, y: 0, width: STUB_WIDTH - 28, height: 30 };
  writeText(doc, "VOTRE BILLET", { ...stub, y: 190 }, { font: "bold", size: 14, color: COLORS.bark, align: "center" });
  await drawQrCode(doc, getTicketUrl(reservation.publicId), stubX);
  writeText(doc, "À présenter à votre arrivée,", { ...stub, y: 392 }, { ...small, align: "center" });
  writeText(doc, "imprimé ou sur votre téléphone", { ...stub, y: 408 }, { ...small, align: "center" });
}

/**
 * Create the ticket of a reservation: one landscape A4 page for the whole group.
 *
 * Args :
 * reservation (Reservation): confirmed reservation.
 * details (TicketDetails): state of the payment.
 * photo (Buffer | null): photo to show in the circle, in any usual format.
 *
 * Return :
 * The PDF file (Promise<Buffer>)
 */
export async function buildTicketPdf(reservation: Reservation, details: TicketDetails, photo: Buffer | null): Promise<Buffer> {
  const square: Buffer | null = photo && await toSquarePhoto(photo);
  const { doc, file } = openPdf({
    size: "A4", layout: "landscape", info: { Title: `Billet - ${FARM.name}`, Author: FARM.name },
  });
  doc.addPage();
  await drawVisit(doc, reservation, details, square);
  doc.end();
  return file;
}
