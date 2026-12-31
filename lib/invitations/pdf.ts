import { FARM } from "../farm.ts";
import { drawFarmSide } from "../farm-sheet.ts";
import { openImage, openPdf } from "../pdf.ts";
import type { PdfDocument as Document, PdfImage } from "../pdf.ts";
import { toSquarePhoto } from "../ticket-sheet.ts";
import type { InvitationContent } from "./content.ts";
import { FRONT, prepareFront, TICKET_SCALE } from "./fronts.ts";
import type { Party } from "./fronts.ts";
import { fillText } from "./texts.ts";
import type { InvitationTexts } from "./texts.ts";

const CARDS_PER_SHEET = 2;
// The reduced names of the map would be hard to read
const MAP_TEXT_SCALE = 1.25;

/**
 * Draw the same card on both halves of a portrait A4 page.
 *
 * Args :
 * doc (Document): PDF being written.
 * draw (function): draws one card at the origin.
 *
 * Return :
 * Nothing (void)
 */
function drawPage(doc: Document, draw: (doc: Document) => void): void {
  doc.addPage();
  for (let index: number = 0; index < CARDS_PER_SHEET; index += 1) {
    doc.save().translate(0, index * FRONT.height);
    draw(doc);
    doc.restore();
  }
}

/**
 * Create the invitations to print: A4 sheets with two sides, each one to cut into two A5 cards.
 *
 * Args :
 * party (Party): date, times and programme of the reservation.
 * content (InvitationContent): what the customer wrote.
 * texts (InvitationTexts): texts of the farm.
 * photos (Buffer[]): chosen photos, in any usual format.
 *
 * Return :
 * The PDF file (Promise<Buffer>)
 */
export async function buildInvitationPdf(
  party: Party, content: InvitationContent, texts: InvitationTexts, photos: Buffer[],
): Promise<Buffer> {
  const squares: Buffer[] = await Promise.all(photos.map(toSquarePhoto));
  const { doc, file } = openPdf({ size: "A4", info: { Title: `${texts.card_title} - ${FARM.name}`, Author: FARM.name } });
  // Opened once, so that many cards do not repeat the photos in the file
  const images: PdfImage[] = squares.map((square) => openImage(doc, square));
  const drawFront = prepareFront(party, content, texts, images);
  const back = {
    contact: texts.back_contact, farm: texts.back_farm, activities: texts.back_activities.split("\n"), map: texts.back_map,
    website: fillText(texts.back_website, { "{site}": new URL(FARM.website).hostname }),
  };
  for (let sheet: number = 0; sheet < Math.ceil(content.cards / CARDS_PER_SHEET); sheet += 1) {
    drawPage(doc, drawFront);
    drawPage(doc, () => drawFarmSide(doc.scale(TICKET_SCALE), back, MAP_TEXT_SCALE));
  }
  doc.end();
  return file;
}
