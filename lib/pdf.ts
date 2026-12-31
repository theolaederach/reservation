import path from "node:path";
import PDFDocument from "pdfkit";

export type PdfDocument = InstanceType<typeof PDFDocument>;
/** Image already added to a PDF, which several pages can show. */
export type PdfImage = { width: number; height: number };
export type FontName = "title" | "titleBold" | "text" | "bold" | "italic";

const FONT_FILES: Record<FontName, string> = {
  title: "mulish/files/mulish-latin-400-normal.woff",
  titleBold: "mulish/files/mulish-latin-700-normal.woff",
  text: "inter/files/inter-latin-400-normal.woff",
  bold: "inter/files/inter-latin-700-normal.woff",
  italic: "inter/files/inter-latin-400-italic.woff",
};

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
 * Add an image to a PDF without drawing it yet.
 *
 * Args :
 * doc (PdfDocument): PDF being written.
 * image (Buffer): JPEG or PNG image.
 *
 * Return :
 * The image, to draw as often as needed (PdfImage)
 */
export function openImage(doc: PdfDocument, image: Buffer): PdfImage {
  // The types of the library leave this method out
  return (doc as unknown as { openImage: (source: Buffer) => PdfImage }).openImage(image);
}

/**
 * Create a PDF with the fonts of the site.
 *
 * Args :
 * options (object): options of the PDF library, such as the size of the pages.
 *
 * Return :
 * The document to draw, and its content once the document ends ({ doc: PdfDocument; file: Promise<Buffer> })
 */
export function openPdf(options: PDFKit.PDFDocumentOptions): { doc: PdfDocument; file: Promise<Buffer> } {
  const doc: PdfDocument = new PDFDocument({ margin: 0, autoFirstPage: false, lang: "fr-CH", ...options });
  const chunks: Buffer[] = [];
  const file: Promise<Buffer> = new Promise((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  for (const [name, fontPath] of Object.entries(FONT_FILES)) {
    doc.registerFont(name, path.join(process.cwd(), "node_modules/@fontsource", fontPath));
  }
  return { doc, file };
}
