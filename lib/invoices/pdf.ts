import path from "node:path";
import { SwissQRBill } from "swissqrbill/pdf";
import { formatIBAN, formatSCORReference } from "swissqrbill/utils";
import { FARM } from "../farm.ts";
import { formatDate, formatPrice, formatShortDate } from "../format.ts";
import { openPdf, toPrintable } from "../pdf.ts";
import type { FontName } from "../pdf.ts";
import { getPaymentReference } from "./invoices.ts";
import type { Invoice } from "./invoices.ts";

// Every size is in points, on a portrait A4 sheet of 595 x 842
const LEFT = 56;
const RIGHT = 539;
const AMOUNT_WIDTH = 90;
const BARK = "#3c2e32";
const MEADOW = "#a3d252";
// The payment part fills the bottom of the sheet
const BILL_TOP = 841.89 - SwissQRBill.height;

/**
 * Create the invoice as a PDF, with its Swiss QR bill at the bottom.
 *
 * Args :
 * invoice (Invoice): invoice to print.
 *
 * Return :
 * The PDF file (Promise<Buffer>)
 */
export async function buildInvoicePdf(invoice: Invoice): Promise<Buffer> {
  const { debtor, number } = invoice;
  const reference: string = getPaymentReference(number);
  const { doc, file } = openPdf({ size: "A4", info: { Title: `Facture ${number} - ${FARM.name}`, Author: FARM.name } });
  doc.addPage();

  const write = (text: string, x: number, y: number, width: number, font: FontName = "text", size: number = 10, align: "left" | "right" = "left"): number => {
    doc.font(font).fontSize(size).fillColor("#000000").text(toPrintable(text), x, y, { width, align, lineGap: 2 });
    return doc.y;
  };

  doc.rect(0, 0, 595.28, 10).fill(MEADOW);
  doc.image(path.join(process.cwd(), "assets/vouchers/logo.png"), LEFT, 32, { fit: [130, 48] });
  write([invoice.creditor, FARM.name, FARM.street, FARM.cityLabel, FARM.phone, FARM.email].join("\n"), LEFT, 92, 230, "text", 9);
  write([
    debtor.organisation, debtor.street, `${debtor.postalCode} ${debtor.city}`,
    ...(debtor.reference ? [`Référence : ${debtor.reference}`] : []),
  ].join("\n"), 330, 92, RIGHT - 330);

  doc.font("titleBold").fontSize(20).fillColor(BARK).text(`Facture ${number}`, LEFT, 192);
  let y: number = write(
    `Date : ${formatShortDate(invoice.issuedOn)}   ·   Visite : ${formatDate(invoice.visitDate)}   ·   Payable jusqu'au ${formatShortDate(invoice.dueOn)}`,
    LEFT, 222, RIGHT - LEFT, "text", 9,
  );
  if (invoice.status === "cancelled") y = write("FACTURE ANNULÉE", LEFT, y + 2, RIGHT - LEFT, "bold", 11);
  else if (invoice.replacesNumber) y = write(`Annule et remplace la facture ${invoice.replacesNumber}.`, LEFT, y + 2, RIGHT - LEFT, "bold", 9);

  // Few lines can wrap. Many get closer and are cut, so the total always stays above the payment part
  const canWrap: boolean = invoice.lines.length <= 5;
  const step: number = Math.min(22, Math.floor((BILL_TOP - 100 - y) / (invoice.lines.length + 1)));
  const size: number = step < 18 ? 8 : 10;
  y += 14;
  for (const line of invoice.lines) {
    doc.moveTo(LEFT, y).lineTo(RIGHT, y).lineWidth(0.5).stroke(BARK);
    const label: string = toPrintable(line.label);
    const width: number = RIGHT - LEFT - AMOUNT_WIDTH - 10;
    doc.font("text").fontSize(size).fillColor("#000000");
    const height: number = canWrap ? Math.max(step, Math.min(48, doc.heightOfString(label, { width }) + 10)) : step;
    doc.text(label, LEFT, y + 4, { width, height: height - 4, ellipsis: true });
    write(formatPrice(line.amountCents), RIGHT - AMOUNT_WIDTH, y + 4, AMOUNT_WIDTH, "text", size, "right");
    y += height;
  }
  doc.moveTo(LEFT, y).lineTo(RIGHT, y).lineWidth(1.5).stroke(BARK);
  write("Total", LEFT, y + 6, 200, "bold", 12);
  write(formatPrice(invoice.amountCents), RIGHT - AMOUNT_WIDTH, y + 6, AMOUNT_WIDTH, "bold", 12, "right");
  write(
    `Non assujetti à la TVA. Compte : ${formatIBAN(invoice.iban)}. Référence : ${formatSCORReference(reference)}.`,
    LEFT, y + 30, RIGHT - LEFT, "text", 8,
  );

  // A cancelled invoice must not be paid
  if (invoice.status !== "cancelled") {
    const [postalCode, ...city] = FARM.city.split(" ");
    new SwissQRBill({
      currency: "CHF", amount: invoice.amountCents / 100, reference, message: `Facture ${number}`,
      creditor: { account: invoice.iban, name: toPrintable(invoice.creditor), address: FARM.street, zip: postalCode, city: city.join(" "), country: "CH" },
      debtor: {
        name: toPrintable(debtor.organisation), address: toPrintable(debtor.street), zip: debtor.postalCode, city: toPrintable(debtor.city), country: "CH",
      },
    }, { language: "FR" }).attachTo(doc, 0, BILL_TOP);
  }
  doc.end();
  return file;
}
