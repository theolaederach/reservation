import { existsSync } from "node:fs";
import path from "node:path";
import { FARM } from "../farm.ts";
import { formatTime } from "../format.ts";
import { openPdf, toPrintable } from "../pdf.ts";
import type { FontName, PdfDocument } from "../pdf.ts";
import type { Reservation } from "../booking/reservations.ts";
import { isFullDay } from "./rates.ts";
import type { VisitTexts } from "./support.ts";

export type Statement = { classCents: number; extraCents: number; cantonCents: number };

type Box = { x: number; y: number; width: number; height: number };
type Mood = "happy" | "neutral" | "sad";

// Every size is in points, on a portrait A4 sheet of 595 x 842
const LEFT = 50;
const WIDTH = 495;
const HALF = WIDTH / 2;
const GREY = "#bfbfbf";
const GREEN = "#8dae10";
// The official sheets name the locality of the farm's commune
const LOCALITY = "Domdidier";
const POSTAL_CITY = `1564 ${LOCALITY}`;

/**
 * Write a text in a box. What does not fit is cut, so the sheet always stays on one page.
 *
 * Args :
 * doc (PdfDocument): PDF being written.
 * text (string): text to write.
 * box (Box): available space.
 * style (object): font, size and alignment.
 *
 * Return :
 * Nothing (void)
 */
function write(
  doc: PdfDocument, text: string, { x, y, width, height }: Box,
  { font = "text", size = 9.5, align = "left", color = "#000000" }: { font?: FontName; size?: number; align?: "left" | "center"; color?: string } = {},
): void {
  const printable: string = toPrintable(text);
  let fitted: number = size;
  // A long text gets smaller before it is cut
  while (fitted > 6.5 && doc.font(font).fontSize(fitted).heightOfString(printable, { width }) > height) fitted -= 0.5;
  doc.font(font).fontSize(fitted).fillColor(color).text(printable, x, y, { width, height, align, ellipsis: true });
}

/**
 * Write a bold label followed by its value.
 *
 * Args :
 * doc (PdfDocument): PDF being written.
 * label (string): name of the field.
 * value (string): content of the field.
 * box (Box): available space.
 *
 * Return :
 * Nothing (void)
 */
function writeField(doc: PdfDocument, label: string, value: string, box: Box): void {
  write(doc, label, box, { font: "bold" });
  const offset: number = doc.font("bold").fontSize(9.5).widthOfString(label) + 5;
  write(doc, value, { ...box, x: box.x + offset, width: box.width - offset });
}

const frame = (doc: PdfDocument, { x, y, width, height }: Box): void => void doc.rect(x, y, width, height).lineWidth(0.8).stroke("#000000");
const line = (doc: PdfDocument, x1: number, y1: number, x2: number, y2: number): void => void doc.moveTo(x1, y1).lineTo(x2, y2).lineWidth(0.8).stroke("#000000");
const dots = (doc: PdfDocument, x: number, y: number, width: number): void =>
  void doc.moveTo(x, y).lineTo(x + width, y).lineWidth(0.7).dash(1, { space: 2 }).stroke("#000000").undash();

/**
 * Open a sheet with its title, its logo and the grey band of its first part.
 *
 * Args :
 * title (string): title of the file.
 *
 * Return :
 * The document to draw, and its content once it ends ({ doc: PdfDocument; file: Promise<Buffer> })
 */
function openSheet(title: string): { doc: PdfDocument; file: Promise<Buffer> } {
  const { doc, file } = openPdf({ size: "A4", info: { Title: title, Author: FARM.name } });
  doc.addPage();
  doc.rect(195, 30, 190, 46).fill(GREY);
  write(doc, "Décompte de prestations", { x: 195, y: 38, width: 190, height: 20 }, { font: "bold", size: 12.5, align: "center" });
  const logo: string = path.join(process.cwd(), "assets/school/logo.png");
  if (existsSync(logo)) {
    doc.image(logo, 400, 24, { fit: [145, 58], align: "right" });
  } else {
    // The name stands for the official logo until the farm provides it
    write(doc, "L'école\nà la ferme", { x: 400, y: 24, width: 145, height: 44 }, { font: "titleBold", size: 17, color: GREEN });
    write(doc, "www.ecolealaferme.ch", { x: 400, y: 68, width: 145, height: 12 }, { font: "bold", size: 7.5 });
  }
  return { doc, file };
}

/**
 * Draw the grey band of a part of the sheet.
 *
 * Args :
 * doc (PdfDocument): PDF being written.
 * text (string): title of the part.
 * y (number): top of the band.
 *
 * Return :
 * Nothing (void)
 */
function drawBand(doc: PdfDocument, text: string, y: number): void {
  doc.font("bold").fontSize(13);
  const width: number = doc.widthOfString(text) + 8;
  doc.rect(LEFT + width, y, WIDTH - width, 15).fill(GREY);
  write(doc, text, { x: LEFT, y, width, height: 18 }, { font: "bold", size: 13 });
}

/**
 * Draw a face. The fonts of the site have no such character.
 *
 * Args :
 * doc (PdfDocument): PDF being written.
 * x (number): centre from the left.
 * y (number): centre from the top.
 * mood (Mood): expression of the face.
 *
 * Return :
 * Nothing (void)
 */
function drawFace(doc: PdfDocument, x: number, y: number, mood: Mood): void {
  doc.circle(x, y, 9).lineWidth(1).stroke("#000000");
  doc.circle(x - 3, y - 2.5, 1.1).fill("#000000");
  doc.circle(x + 3, y - 2.5, 1.1).fill("#000000");
  // The middle of the mouth goes down for a smile
  const bend: number = { happy: 4, neutral: 0, sad: -4 }[mood];
  const mouth: number = mood === "sad" ? y + 5 : y + 3;
  doc.moveTo(x - 4, mouth).quadraticCurveTo(x, mouth + bend, x + 4, mouth).lineWidth(1).stroke("#000000");
}

/**
 * Draw the five answers, from very happy to very disappointed.
 *
 * Args :
 * doc (PdfDocument): PDF being written.
 * y (number): top of the row.
 * height (number): height of the row.
 *
 * Return :
 * Nothing (void)
 */
function drawFaces(doc: PdfDocument, y: number, height: number): void {
  const answers: Mood[][] = [["happy", "happy"], ["happy"], ["neutral"], ["sad"], ["sad", "sad"]];
  const width: number = WIDTH / answers.length;
  answers.forEach((moods, index) => {
    const x: number = LEFT + index * width;
    frame(doc, { x, y, width, height });
    moods.forEach((mood, place) => drawFace(doc, x + width / 2 + (place - (moods.length - 1) / 2) * 24, y + height / 2, mood));
  });
}

const writeLongDate = (date: string): string => new Intl.DateTimeFormat("fr-FR", {
  timeZone: "UTC", day: "numeric", month: "long", year: "numeric",
}).format(new Date(`${date}T00:00:00Z`));

// Amounts of the official sheet, such as "300.-" or "82.50"
const writeFrancs = (cents: number): string => `Frs. ${cents % 100 === 0 ? `${cents / 100}.-` : (cents / 100).toFixed(2)}`;

/**
 * Create the sheet sent before the visit: farm, school, goals and programme.
 *
 * Args :
 * reservation (Reservation): visit of the school.
 * texts (VisitTexts): texts of this visit.
 *
 * Return :
 * The PDF of one page (Promise<Buffer>)
 */
export async function buildPreparationPdf(reservation: Reservation, texts: VisitTexts): Promise<Buffer> {
  const { contact, group, party } = reservation;
  const { doc, file } = openSheet("Préparation et déroulement de la visite");
  drawBand(doc, "Préparation et déroulement", 100);

  /**
   * Draw a table of two columns and give the box of each cell.
   *
   * Args :
   * top (number): top of the table.
   * heights (number[]): height of each row.
   * cells (array): label and value of the left and right cells of each row.
   *
   * Return :
   * The bottom of the table (number)
   */
  const drawTable = (top: number, heights: number[], cells: [string, string][][]): number => {
    let y: number = top;
    heights.forEach((height, row) => {
      cells[row].forEach(([label, value], column) => {
        frame(doc, { x: LEFT + column * HALF, y, width: HALF, height });
        writeField(doc, label, value, { x: LEFT + column * HALF + 5, y: y + 6, width: HALF - 10, height: height - 8 });
      });
      y += height;
    });
    return y;
  };

  const nameEnd: number = FARM.owner.indexOf(" ");
  write(doc, `Ferme d'accueil / prestataire : ${FARM.name}`, { x: LEFT, y: 126, width: WIDTH, height: 14 }, { font: "bold" });
  let y: number = drawTable(141, [22, 22, 22], [
    [["Nom :", FARM.owner.slice(nameEnd + 1)], ["Prénom :", FARM.owner.slice(0, nameEnd)]],
    [["Adresse :", FARM.street], ["NPA / lieu :", POSTAL_CITY]],
    [["Téléphone :", FARM.phone.replace("+41 ", "0")], ["E-mail :", FARM.email]],
  ]);

  write(doc, "Enseignant-e (adresse de facturation)", { x: LEFT, y: y + 12, width: HALF, height: 14 }, { font: "bold" });
  write(doc, "Coordonnées de l'école", { x: LEFT + HALF + 5, y: y + 12, width: HALF, height: 14 }, { font: "bold" });
  const schoolCity: string = `${group?.postalCode ?? ""} ${group?.city ?? ""}`;
  y = drawTable(y + 27, [34, 34, 22, 22], [
    [["Nom / prénom :", contact?.name ?? ""], ["École / commune :", group?.organisation ?? ""]],
    [["Adresse :", `${group?.street ?? ""}\n${schoolCity}`], ["NPA / lieu :", schoolCity]],
    [["Téléphone :", contact?.phone ?? ""], ["E-mail :", contact?.email ?? ""]],
    [["E-mail :", contact?.email ?? ""], ["Nombre d'élèves / degrés :", `${party.children} / ${group?.grades ?? ""}`]],
  ]);

  write(doc, "Visite à la ferme", { x: LEFT, y: y + 14, width: WIDTH, height: 14 }, { font: "bold" });
  y += 29;
  const drawRow = (height: number, label: string, value: string): void => {
    frame(doc, { x: LEFT, y, width: WIDTH, height });
    writeField(doc, label, value, { x: LEFT + 5, y: y + 7, width: WIDTH - 10, height: height - 9 });
    y += height;
  };
  drawRow(26, "Date :", writeLongDate(reservation.date));
  drawRow(34, "Thème de la visite :", texts.theme);
  drawRow(54, "Objectifs pédagogiques :", texts.goals);

  const steps: string = texts.programme.split("\n").map((step) => step.trim()).filter(Boolean).map((step, index) => `${index + 1}. ${step}`).join("\n");
  frame(doc, { x: LEFT, y, width: WIDTH, height: 150 });
  write(doc, "Programme", { x: LEFT + 5, y: y + 7, width: WIDTH - 10, height: 14 }, { font: "bold" });
  write(doc, steps, { x: LEFT + 5, y: y + 24, width: WIDTH - 10, height: 120 });
  y += 150;

  frame(doc, { x: LEFT, y, width: WIDTH, height: 116 });
  const row = (index: number, height: number = 24): Box => ({ x: LEFT + 5, y: y + 8 + index * 27, width: WIDTH - 10, height });
  writeField(doc, "Programme en cas de mauvais temps :", texts.badWeather, row(0));
  writeField(doc, "Arrivée de la classe :", formatTime(reservation.startMinute), { ...row(1), width: HALF - 10 });
  writeField(doc, "Départ :", formatTime(reservation.endMinute), { ...row(1), x: LEFT + HALF, width: HALF - 10 });
  writeField(doc, "Personnel accompagnant :", party.adults > 0 ? `oui, ${party.adults} ${party.adults > 1 ? "personnes" : "personne"}` : "non", row(2));
  writeField(doc, "Équipement vestimentaire des élèves :", texts.clothing, row(3));

  write(doc, "- 1 -", { x: LEFT, y: 808, width: WIDTH, height: 12 }, { size: 8, align: "center" });
  doc.end();
  return file;
}

/**
 * Create the sheet sent after the visit: amounts, signatures and evaluation to fill in by hand.
 *
 * Args :
 * reservation (Reservation): visit of the school.
 * statement (Statement): what the class and the canton pay.
 *
 * Return :
 * The PDF of one page (Promise<Buffer>)
 */
export async function buildStatementPdf(reservation: Reservation, { classCents, extraCents, cantonCents }: Statement): Promise<Buffer> {
  const { doc, file } = openSheet("Décompte et évaluation de la visite");
  write(doc, "Décompte des prestations (selon barème cantonal)", { x: LEFT, y: 100, width: WIDTH, height: 14 }, { font: "bold" });

  const widths: number[] = [42, 54, 80, 72, 95, 72, 80];
  const isDay: boolean = isFullDay(reservation.endMinute - reservation.startMinute);
  const amounts: string[] = [
    writeFrancs(cantonCents), writeFrancs(classCents), extraCents === 0 ? "Frs." : writeFrancs(extraCents),
    writeFrancs(classCents + extraCents), writeFrancs(classCents + extraCents + cantonCents),
  ];
  const blank: string[] = amounts.map(() => "Frs.");
  const table: { height: number; cells: string[] }[] = [
    { height: 52, cells: [
      "Unité", "Heures (sur place)", "Montant total octroyé par le canton", "Montant facturé à la classe",
      "Frais supplémentaires (repas, matériel, etc.) facturés à la classe", "Montant total facturé à la classe",
      "Montant total en faveur du prestataire",
    ] },
    { height: 22, cells: ["1/2 jour", "env. 3 h", ...(isDay ? blank : amounts)] },
    { height: 22, cells: ["1 jour", "env. 5 h", ...(isDay ? amounts : blank)] },
  ];
  let y: number = 118;
  table.forEach(({ height, cells }, index) => {
    let x: number = LEFT;
    cells.forEach((text, column) => {
      frame(doc, { x, y, width: widths[column], height });
      write(doc, text, { x: x + 4, y: y + 6, width: widths[column] - 8, height: height - 8 }, { size: 8.5, font: index === 0 || column === 6 ? "bold" : "text" });
      x += widths[column];
    });
    y += height;
  });

  y += 12;
  const third: number = WIDTH / 3;
  ["Lieu et date", "Signature de la famille prestataire", "Signature de l'enseignant-e"].forEach((label, index) => {
    const x: number = LEFT + index * third;
    frame(doc, { x, y, width: third, height: 56 });
    write(doc, label, { x: x + 5, y: y + 5, width: third - 10, height: 12 }, { font: "bold", size: 8.5 });
    if (index === 0) write(doc, `${LOCALITY}, le ${writeLongDate(reservation.date)}`, { x: x + 5, y: y + 36, width: third - 10, height: 14 }, { size: 8.5 });
    else dots(doc, x + 8, y + 47, third - 16);
  });

  y += 70;
  drawBand(doc, "Évaluation", y);
  write(
    doc,
    "Le prestataire et l'enseignant-e préparent ensemble le déroulement de la journée à la ferme. Cela permet de fixer les objectifs de " +
      "l'enseignement dispensé et évitera d'éventuels malentendus.\nÀ la suite de la visite, l'enseignant-e pourra donner ses premières impressions au " +
      "prestataire. Ensuite, ils rempliront ensemble une brève évaluation. Cette évaluation est indispensable pour garantir la qualité des " +
      "prestations du programme L'école à la ferme à long terme.",
    { x: LEFT, y: y + 22, width: WIDTH, height: 62 }, { size: 9 },
  );

  y += 92;
  write(doc, "Famille prestataire :", { x: LEFT, y, width: WIDTH, height: 14 }, { font: "bold" });
  y += 15;
  frame(doc, { x: LEFT, y, width: WIDTH, height: 140 });
  write(doc, "Investissement en heures pour :", { x: LEFT + 5, y: y + 6, width: WIDTH - 10, height: 14 }, { font: "bold" });
  const hours: [string, number, number][] = [["Préparation :", 5, 65], ["Organisation :", 130, 68], ["Évaluation :", 262, 58], ["Total :", 380, 34]];
  for (const [label, x, offset] of hours) {
    write(doc, label, { x: LEFT + x, y: y + 28, width: offset + 10, height: 14 });
    line(doc, LEFT + x + offset, y + 40, LEFT + x + offset + 45, y + 40);
  }
  line(doc, LEFT, y + 52, LEFT + WIDTH, y + 52);
  write(doc, "Remarques", { x: LEFT + 5, y: y + 57, width: WIDTH - 10, height: 14 });
  for (const offset of [84, 104, 124]) dots(doc, LEFT + 8, y + offset, WIDTH - 16);
  y += 140;
  frame(doc, { x: LEFT, y, width: WIDTH, height: 20 });
  write(doc, "La journée EàF sur notre exploitation a répondu à mes attentes :", { x: LEFT + 5, y: y + 5, width: WIDTH - 10, height: 14 });
  drawFaces(doc, y + 20, 32);

  y += 64;
  write(doc, "Enseignant-e :", { x: LEFT, y, width: WIDTH, height: 14 }, { font: "bold" });
  y += 15;
  frame(doc, { x: LEFT, y, width: WIDTH, height: 38 });
  write(doc, "Les objectifs pédagogiques ont-ils été atteints ?", { x: LEFT + 5, y: y + 5, width: WIDTH - 10, height: 14 });
  // Far enough apart to circle one of them
  ["Oui", "Non"].forEach((answer, index) => write(doc, answer, { x: LEFT + 20 + index * 60, y: y + 21, width: 40, height: 14 }));
  y += 38;
  frame(doc, { x: LEFT, y, width: WIDTH, height: 84 });
  write(doc, "Remarques", { x: LEFT + 5, y: y + 5, width: WIDTH - 10, height: 14 });
  for (const offset of [32, 52, 72]) dots(doc, LEFT + 8, y + offset, WIDTH - 16);
  y += 84;
  frame(doc, { x: LEFT, y, width: WIDTH, height: 20 });
  write(doc, "La journée EàF a répondu à mes attentes :", { x: LEFT + 5, y: y + 5, width: WIDTH - 10, height: 14 });
  drawFaces(doc, y + 20, 32);

  write(doc, "- 2 -", { x: LEFT, y: 816, width: WIDTH, height: 12 }, { size: 8, align: "center" });
  doc.end();
  return file;
}
