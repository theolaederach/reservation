import { FARM } from "./farm.ts";
import type { PdfDocument as Document } from "./pdf.ts";
import { CARD, COLORS, drawTicket, STUB_WIDTH, writeText } from "./ticket-sheet.ts";
import type { Box, TextStyle } from "./ticket-sheet.ts";

type Point = [number, number];

export type FarmSideTexts = { contact: string; farm: string; activities: string[]; map: string; website: string };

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
 * Draw the roads that lead to the farm.
 *
 * Args :
 * doc (Document): PDF being written.
 * box (Box): available space.
 * textScale (number): 1 for the usual size of the names.
 *
 * Return :
 * Nothing (void)
 */
function drawMap(doc: Document, box: Box, textScale: number): void {
  const place = ([x, y]: Point): Point => [box.x + ((x - 40) * box.width) / 670, box.y + ((y - 120) * box.height) / 580];
  for (const road of ROADS) {
    road.map(place).forEach(([x, y], index) => (index === 0 ? doc.moveTo(x, y) : doc.lineTo(x, y)));
    doc.lineWidth(3.5).lineJoin("round").lineCap("round").stroke(COLORS.meadow);
  }
  for (const { name, distance, at, label, align } of TOWNS) {
    doc.circle(...place(at), 3.5).fill(COLORS.bark);
    const [x, labelY] = place(label);
    // Larger names above their town grow upwards, away from the road
    const y: number = label[1] < at[1] ? labelY - 22 * (textScale - 1) : labelY;
    const width: number = 130 * textScale;
    const options = { width, align, lineBreak: false } as const;
    const labelX: number = align === "right" ? x - width : x;
    doc.font("bold").fontSize(9 * textScale).fillColor(COLORS.barkDark).text(name, labelX, y, options);
    doc.font("text").fontSize(8.5 * textScale).fillColor("#000000").text(distance, labelX, y + 11 * textScale, options);
  }
  const [farmX, farmY] = place(FARM_POINT);
  doc.circle(farmX, farmY, 7).fill(COLORS.test);
  doc.circle(farmX, farmY, 2.5).fill("#ffffff");
  doc.font("bold").fontSize(11 * textScale).fillColor(COLORS.test)
    .text(FARM.name, farmX + 14, farmY - 10 * textScale, { width: 140 * textScale, lineBreak: false });
}

/**
 * Draw the side with the farm: contact details, activities and way there.
 *
 * Args :
 * doc (Document): PDF being written.
 * texts (FarmSideTexts): titles and activities to show.
 * textScale (number): more than 1 when the sheet is printed smaller than A4.
 *
 * Return :
 * Nothing (void)
 */
export function drawFarmSide(doc: Document, texts: FarmSideTexts, textScale: number = 1): void {
  // The stub is mirrored, so both sides match on a sheet flipped on its short edge
  const stubX: number = CARD.x + STUB_WIDTH;
  drawTicket(doc, stubX);

  const stub: Box = { x: CARD.x + 26, y: 0, width: STUB_WIDTH - 46, height: 40 };
  const label: TextStyle = { font: "bold", size: 9 * textScale, minSize: 7, color: COLORS.bark };
  const text: TextStyle = { font: "text", size: 11.5 * textScale, minSize: 8 };
  writeText(doc, texts.contact, { ...stub, y: 172 }, label);
  writeText(doc, FARM.owner, { ...stub, y: 190 }, { ...text, font: "bold", size: 13 * textScale });
  writeText(doc, `${FARM.street}\n${FARM.cityLabel}`, { ...stub, y: 212 }, text);
  writeText(doc, FARM.phone, { ...stub, y: 256 }, { ...text, font: "bold" });
  writeText(doc, FARM.email, { ...stub, y: 275 }, text);
  writeText(doc, texts.farm, { ...stub, y: 336 }, label);
  texts.activities.forEach((name, index) =>
    writeText(doc, name, { ...stub, y: 354 + index * 24, height: 24 }, { font: "titleBold", size: 15, minSize: 9, color: COLORS.forest }));

  const left: number = stubX + 32;
  const width: number = CARD.x + CARD.width - left - 28;
  writeText(doc, texts.map, { x: left, y: 134, width, height: 54 }, { font: "title", size: 36, minSize: 20, color: COLORS.barkDark });
  drawMap(doc, { x: left, y: 190, width, height: 310 }, textScale);
  writeText(doc, texts.website, { x: left, y: 524, width, height: 18 }, { font: "bold", size: 11 * textScale, minSize: 9 });
}
