import path from "node:path";
import type { Reservation } from "../booking/reservations.ts";
import { FARM } from "../farm.ts";
import { formatDate, formatTime } from "../format.ts";
import type { PdfDocument as Document, PdfImage } from "../pdf.ts";
import { CARD, COLORS, drawPhoto, drawTicket, PHOTO_SIZE, STUB_WIDTH, writeText } from "../ticket-sheet.ts";
import type { Box, TextStyle } from "../ticket-sheet.ts";
import { shortenOption } from "./content.ts";
import type { InvitationContent } from "./content.ts";
import type { InvitationStyle } from "./limits.ts";
import { fillText } from "./texts.ts";
import type { InvitationTexts } from "./texts.ts";

type Point = [number, number];
export type Party = Pick<Reservation, "date" | "startMinute" | "endMinute" | "options">;

/** Everything a card shows, ready to write. */
type Front = {
  title: string;
  birthday: string;
  message: string;
  guest: string;
  date: string;
  time: string;
  place: string;
  // Empty without a programme
  programme: string;
  advice: string;
  // Empty when the customer expects no answer
  reply: string;
  labels: { date: string; time: string; place: string; reply: string };
  // Square photos, two at most
  photos: PdfImage[];
};

// Every size is in points. A card is half of a portrait A4 page
export const FRONT = { width: 595.28, height: 420.94 } as const;
// The ticket is drawn like the voucher, on a landscape A4 sheet, then reduced
export const TICKET_SCALE = 595.28 / 841.89;
const PALE = "#e8f4d4";
const LOGO: string = path.join(process.cwd(), "assets/vouchers/logo.png");
const CONFETTI: [x: number, y: number, angle: number][] = [
  [20, 76, 30], [44, 104, 70], [18, 132, 10], [66, 88, 50], [30, 158, 80], [556, 82, 20], [574, 108, 65], [536, 98, 40], [562, 140, 85],
  [578, 160, 15], [298, 58, 25], [14, 330, 60], [578, 336, 35], [16, 392, 20], [580, 398, 75], [120, 408, 45], [262, 410, 10], [404, 408, 70], [520, 409, 30],
];

/**
 * Put together what a card shows.
 *
 * Args :
 * party (Party): date, times and programme of the reservation.
 * content (InvitationContent): what the customer wrote.
 * texts (InvitationTexts): texts of the farm.
 * photos (PdfImage[]): square photos already added to the PDF.
 *
 * Return :
 * The texts and photos of the card (Front)
 */
function describeFront(party: Party, content: InvitationContent, texts: InvitationTexts, photos: PdfImage[]): Front {
  const reply: string[] = [];
  if (content.replyBefore) reply.push(fillText(texts.card_reply_date, { "{date}": formatDate(content.replyBefore) }));
  if (content.replyPhone) reply.push(fillText(texts.card_reply_phone, { "{téléphone}": content.replyPhone }));
  return {
    title: texts.card_title,
    birthday: fillText(content.age === null ? texts.card_birthday_no_age : texts.card_birthday, {
      "{prénom}": content.childName, "{âge}": String(content.age ?? ""),
    }),
    message: content.message,
    guest: `${texts.card_guest} :`,
    date: formatDate(party.date),
    time: `${formatTime(party.startMinute)} à ${formatTime(party.endMinute)}`,
    place: `${FARM.name}\n${FARM.street}\n${FARM.cityLabel}`,
    programme: party.options.length > 0 ? `${texts.card_programme} : ${party.options.map(shortenOption).join(", ")}` : "",
    advice: texts.card_advice,
    reply: reply.join("\n"),
    labels: { date: texts.card_date, time: texts.card_time, place: texts.card_place, reply: texts.card_reply },
    photos,
  };
}

/**
 * Fill a rectangle with the middle of a square photo.
 *
 * Args :
 * doc (Document): PDF being written.
 * photo (PdfImage): square photo.
 * box (Box): rectangle to fill.
 *
 * Return :
 * Nothing (void)
 */
function drawCover(doc: Document, photo: PdfImage, { x, y, width, height }: Box): void {
  const side: number = Math.max(width, height);
  doc.save().rect(x, y, width, height).clip()
    .image(photo as unknown as Buffer, x + (width - side) / 2, y + (height - side) / 2, { width: side }).restore();
}

/**
 * Draw the line where the customer writes the name of a guest by hand.
 *
 * Args :
 * doc (Document): PDF being written.
 * label (string): text before the line.
 * box (Box): position and width.
 *
 * Return :
 * Nothing (void)
 */
function drawGuestLine(doc: Document, label: string, box: Box): void {
  const style: TextStyle = { font: "bold", size: 12, minSize: 8, color: COLORS.barkDark };
  writeText(doc, label, { ...box, width: box.width / 2 }, style);
  // writeText leaves the font and size that it used
  const start: number = box.x + Math.min(box.width / 2, doc.widthOfString(label)) + 7;
  doc.moveTo(start, box.y + 13).lineTo(box.x + box.width, box.y + 13).lineWidth(1).stroke(COLORS.barkDark);
}

/**
 * Write a small title with its value underneath.
 *
 * Args :
 * doc (Document): PDF being written.
 * label (string): small title.
 * value (string): text to show. Nothing is written without it.
 * box (Box): available space, title included.
 * colors (object): colours of the title and of the value.
 * size (number): size of the value.
 *
 * Return :
 * Nothing (void)
 */
function drawFact(
  doc: Document, label: string, value: string, box: Box, colors: { label: string; value: string }, size: number = 11.5,
): void {
  if (!value) return;
  writeText(doc, label, { ...box, height: 12 }, { font: "bold", size: 8.5, minSize: 7, color: colors.label });
  writeText(doc, value, { ...box, y: box.y + 12, height: box.height - 12 }, { font: "bold", size, minSize: 7, color: colors.value });
}

/**
 * Draw the bunting at the top of the festive card.
 *
 * Args :
 * doc (Document): PDF being written.
 *
 * Return :
 * Nothing (void)
 */
function drawBunting(doc: Document): void {
  const colors: string[] = [COLORS.meadow, COLORS.sun, COLORS.bark, COLORS.forest];
  const half: number = FRONT.width / 2;
  const flags = 8;
  for (const [side, start] of [0, half].entries()) {
    const at = (part: number): Point => [start + part * half, 10 + 132 * part * (1 - part)];
    for (let flag: number = 0; flag < flags; flag += 1) {
      const [left, right] = [at((flag + 0.08) / flags), at((flag + 0.92) / flags)];
      const [tipX, tipY] = at((flag + 0.5) / flags);
      doc.moveTo(...left).lineTo(...right).lineTo(tipX, tipY + 31).closePath().fill(colors[(flag + side) % colors.length]);
    }
    doc.moveTo(...at(0));
    for (let step: number = 1; step <= 24; step += 1) doc.lineTo(...at(step / 24));
    doc.lineWidth(1.5).stroke(COLORS.barkDark);
  }
}

/**
 * Draw the festive card: bunting, confetti and instant photos.
 *
 * Args :
 * doc (Document): PDF being written.
 * front (Front): texts and photos.
 *
 * Return :
 * Nothing (void)
 */
function drawPartyFront(doc: Document, front: Front): void {
  doc.rect(0, 0, FRONT.width, FRONT.height).fill("#ffffff");
  const colors: string[] = [COLORS.meadow, COLORS.sun, COLORS.bark, COLORS.forest];
  CONFETTI.forEach(([x, y, angle], index) =>
    doc.save().rotate(angle, { origin: [x, y] }).rect(x - 3.5, y - 2, 7, 4).fill(colors[index % colors.length]).restore());
  drawBunting(doc);

  writeText(doc, front.title, { x: 80, y: 82, width: 435, height: 42 }, { font: "titleBold", size: 32, minSize: 13, color: COLORS.barkDark, align: "center" });
  writeText(doc, front.birthday, { x: 80, y: 126, width: 435, height: 28 }, { font: "titleBold", size: 20, minSize: 9, color: COLORS.forest, align: "center" });

  front.photos.forEach((photo, index) => {
    const x: number = index === 0 ? 34 : FRONT.width - 166;
    const y = 166;
    doc.save().rotate(index === 0 ? -6 : 5, { origin: [x + 66, y + 73] });
    doc.rect(x + 3, y + 4, 132, 146).fill("#d9d5d6");
    doc.rect(x, y, 132, 146).fill("#ffffff").rect(x, y, 132, 146).lineWidth(0.7).stroke("#b9b1b3");
    drawCover(doc, photo, { x: x + 7, y: y + 7, width: 118, height: 118 });
    // Turned photos have rough edges on some screens, so a white frame covers them
    doc.rect(x + 7, y + 7, 118, 118).lineWidth(2.5).stroke("#ffffff").restore();
  });

  const x = 186;
  const width: number = FRONT.width - 2 * x;
  writeText(doc, front.message, { x, y: 162, width, height: 82 }, { font: "italic", size: 12.5, minSize: 7, align: "center" });
  drawGuestLine(doc, front.guest, { x: x + 6, y: 248, width: width - 12, height: 18 });
  const when: TextStyle = { font: "bold", size: 14, minSize: 9, align: "center", color: COLORS.barkDark };
  writeText(doc, front.date, { x, y: 273, width, height: 18 }, when);
  writeText(doc, front.time, { x, y: 291, width, height: 18 }, when);
  const [name, street, city] = front.place.split("\n");
  // One text per line, because the library shifts centred lines after a line break
  [`${name}, ${street}`, city].forEach((line, index) =>
    writeText(doc, line, { x, y: 313 + index * 14, width, height: 14 }, { font: "text", size: 10, minSize: 7, align: "center" }));

  doc.roundedRect(34, 346, FRONT.width - 68, 54, 7).fill(PALE);
  const notesWidth: number = front.reply ? 310 : FRONT.width - 96;
  writeText(doc, front.programme, { x: 48, y: 353, width: notesWidth, height: 26 }, { font: "bold", size: 9.5, minSize: 7 });
  writeText(doc, front.advice, { x: 48, y: 381, width: notesWidth, height: 13 }, { font: "text", size: 8.5, minSize: 6 });
  drawFact(doc, front.labels.reply, front.reply, { x: 376, y: 353, width: 174, height: 43 }, { label: COLORS.forest, value: "#000000" }, 9.5);
}

/**
 * Draw the card whose left side is filled by the photos.
 *
 * Args :
 * doc (Document): PDF being written.
 * front (Front): texts and photos.
 *
 * Return :
 * Nothing (void)
 */
function drawPhotosFront(doc: Document, front: Front): void {
  const photosWidth = 232;
  const gap = 4;
  doc.rect(0, 0, FRONT.width, FRONT.height).fill("#ffffff");
  doc.rect(0, 0, photosWidth, FRONT.height).fill(COLORS.meadow);
  const height: number = (FRONT.height - gap * (front.photos.length - 1)) / Math.max(1, front.photos.length);
  front.photos.forEach((photo, index) => drawCover(doc, photo, { x: 0, y: index * (height + gap), width: photosWidth, height }));
  if (front.photos.length > 1) doc.rect(0, height, photosWidth, gap).fill("#ffffff");
  doc.rect(photosWidth, 0, 7, FRONT.height).fill(COLORS.sun);

  const x = 264;
  const width = 303;
  writeText(doc, front.title, { x, y: 20, width, height: 82 }, { font: "titleBold", size: 28, minSize: 14, color: COLORS.barkDark });
  writeText(doc, front.birthday, { x, y: 104, width, height: 26 }, { font: "titleBold", size: 19, minSize: 8, color: COLORS.forest });
  writeText(doc, front.message, { x, y: 133, width, height: 68 }, { font: "text", size: 12, minSize: 7 });
  drawGuestLine(doc, front.guest, { x, y: 206, width, height: 18 });

  doc.roundedRect(x - 10, 234, width + 14, 116, 7).fill(PALE);
  const colors = { label: COLORS.forest, value: "#000000" };
  const right: number = x + 156;
  drawFact(doc, front.labels.date, front.date, { x, y: 243, width: 146, height: 30 }, colors);
  drawFact(doc, front.labels.time, front.time, { x: right, y: 243, width: 142, height: 30 }, colors);
  drawFact(doc, front.labels.place, front.place, { x, y: 280, width: 146, height: 64 }, colors, 10.5);
  drawFact(doc, front.labels.reply, front.reply, { x: right, y: 280, width: 142, height: 64 }, colors, 10.5);
  writeText(doc, front.programme, { x, y: 359, width: 214, height: 26 }, { font: "bold", size: 9, minSize: 6.5 });
  writeText(doc, front.advice, { x, y: 387, width: 214, height: 24 }, { font: "text", size: 8, minSize: 6 });
  doc.image(LOGO, 488, 365, { fit: [82, 38] });
}

/**
 * Draw the green card with large round photos and a brown band.
 *
 * Args :
 * doc (Document): PDF being written.
 * front (Front): texts and photos.
 *
 * Return :
 * Nothing (void)
 */
function drawPosterFront(doc: Document, front: Front): void {
  const bandY = 288;
  // The yellow circle stays on this card, not on the one printed above
  doc.save().rect(0, 0, FRONT.width, FRONT.height).clip();
  doc.rect(0, 0, FRONT.width, FRONT.height).fill(COLORS.meadow);
  doc.circle(560, 40, 95).fill(COLORS.sun).restore();
  const circles: [x: number, y: number, radius: number][] = [[478, 112, 96], [372, 212, 62]];
  front.photos.forEach((photo, index) => {
    const [x, y, radius] = circles[index];
    doc.circle(x, y, radius + 6).fill("#ffffff");
    doc.save().circle(x, y, radius).clip();
    drawCover(doc, photo, { x: x - radius, y: y - radius, width: 2 * radius, height: 2 * radius });
    doc.restore();
  });

  writeText(doc, front.title, { x: 30, y: 22, width: 305, height: 104 }, { font: "titleBold", size: 37, minSize: 16, color: COLORS.barkDark });
  writeText(doc, front.birthday, { x: 30, y: 128, width: 265, height: 34 }, { font: "titleBold", size: 21, minSize: 8, color: COLORS.barkDark });
  writeText(doc, front.message, { x: 30, y: 166, width: 262, height: 80 }, { font: "text", size: 12.5, minSize: 7 });
  drawGuestLine(doc, front.guest, { x: 30, y: 254, width: 262, height: 18 });

  doc.rect(0, bandY, FRONT.width, FRONT.height - bandY).fill(COLORS.bark);
  const colors = { label: COLORS.sun, value: "#ffffff" };
  drawFact(doc, front.labels.date, `${front.date}\n${front.time}`, { x: 30, y: 300, width: 168, height: 60 }, colors, 12);
  drawFact(doc, front.labels.place, front.place, { x: 212, y: 300, width: 174, height: 60 }, colors, 11);
  drawFact(doc, front.labels.reply, front.reply, { x: 400, y: 300, width: 170, height: 60 }, colors, 11);
  doc.moveTo(30, 367).lineTo(FRONT.width - 30, 367).lineWidth(0.7).stroke(COLORS.meadow);
  writeText(doc, front.programme, { x: 30, y: 376, width: 440, height: 14 }, { font: "bold", size: 9.5, minSize: 6.5, color: "#ffffff" });
  writeText(doc, front.advice, { x: 30, y: 393, width: 440, height: 14 }, { font: "text", size: 9, minSize: 6, color: "#ffffff" });
  doc.roundedRect(486, 375, 82, 34, 4).fill("#ffffff");
  doc.image(LOGO, 490, 378, { fit: [74, 28], align: "center", valign: "center" });
}

/**
 * Draw the card that matches the printed voucher and ticket.
 *
 * Args :
 * doc (Document): PDF being written.
 * front (Front): texts and photos.
 *
 * Return :
 * Nothing (void)
 */
function drawTicketFront(doc: Document, front: Front): void {
  const { photos, labels } = front;
  const stubX: number = CARD.x + CARD.width - STUB_WIDTH;
  const left: number = CARD.x + 33;
  const width: number = stubX - left - 28;
  doc.save().scale(TICKET_SCALE);
  drawTicket(doc, stubX);

  writeText(doc, front.title, { x: left, y: 130, width, height: 50 }, { font: "title", size: 38, minSize: 18, color: COLORS.barkDark });
  writeText(doc, front.birthday, { x: left, y: 182, width, height: 32 }, { font: "titleBold", size: 24, minSize: 11, color: COLORS.forest });
  // The photos share the width with equal margins
  const gap: number = (width - photos.length * PHOTO_SIZE) / (photos.length + 1);
  photos.forEach((photo, index) => drawPhoto(doc, photo, left + gap + index * (PHOTO_SIZE + gap), 222));
  const messageY: number = photos.length > 0 ? 398 : 230;
  writeText(doc, front.message, { x: left, y: messageY, width, height: 492 - messageY }, { font: "italic", size: 16, minSize: 8 });
  const small: TextStyle = { font: "text", size: 13, minSize: 9 };
  writeText(doc, front.programme, { x: left, y: 500, width, height: 18 }, { ...small, font: "bold" });
  writeText(doc, front.advice, { x: left, y: 522, width, height: 18 }, small);

  const stub: Box = { x: stubX + 20, y: 0, width: STUB_WIDTH - 40, height: 20 };
  const label: TextStyle = { font: "bold", size: 12, minSize: 8, color: COLORS.bark };
  const fact: TextStyle = { font: "bold", size: 15, minSize: 9 };
  writeText(doc, front.guest, { ...stub, y: 146 }, label);
  doc.moveTo(stub.x, 194).lineTo(stub.x + stub.width, 194).lineWidth(1.2).stroke(COLORS.bark);
  writeText(doc, labels.date, { ...stub, y: 210 }, label);
  writeText(doc, front.date, { ...stub, y: 226, height: 40 }, fact);
  writeText(doc, labels.time, { ...stub, y: 274 }, label);
  writeText(doc, front.time, { ...stub, y: 290 }, fact);
  writeText(doc, labels.place, { ...stub, y: 322 }, label);
  writeText(doc, front.place, { ...stub, y: 338, height: 56 }, { ...fact, size: 13 });
  if (front.reply) {
    writeText(doc, labels.reply, { ...stub, y: 408 }, label);
    writeText(doc, front.reply, { ...stub, y: 424, height: 60 }, { ...fact, size: 13 });
  }
  doc.restore();
}

const DRAWINGS: Record<InvitationStyle, (doc: Document, front: Front) => void> = {
  party: drawPartyFront, photos: drawPhotosFront, poster: drawPosterFront, ticket: drawTicketFront,
};

/**
 * Prepare the side with the invitation, in the style chosen by the customer.
 *
 * Args :
 * party (Party): date, times and programme of the reservation.
 * content (InvitationContent): what the customer wrote.
 * texts (InvitationTexts): texts of the farm.
 * photos (PdfImage[]): square photos already added to the PDF.
 *
 * Return :
 * A function that draws one card at the origin of the page (function)
 */
export function prepareFront(
  party: Party, content: InvitationContent, texts: InvitationTexts, photos: PdfImage[],
): (doc: Document) => void {
  const front: Front = describeFront(party, content, texts, photos);
  return (doc) => DRAWINGS[content.style](doc, front);
}
