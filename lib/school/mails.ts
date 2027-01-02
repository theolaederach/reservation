import type { Pool } from "mysql2/promise";
import { getPayment } from "../admin/reservations.ts";
import { appUrl } from "../app-url.ts";
import { farmToday } from "../booking/time.ts";
import type { Reservation } from "../booking/reservations.ts";
import { FARM } from "../farm.ts";
import { formatDate } from "../format.ts";
import { getExtraLines, getInvoice } from "../invoices/invoices.ts";
import type { Invoice } from "../invoices/invoices.ts";
import { buildInvoicePdf } from "../invoices/pdf.ts";
import { attachInvoice } from "../mail/invoice.ts";
import type { Mail } from "../mail/mailer.ts";
import { calendarFile, composeMail, customerLink, listFacts } from "../mail/reservation.ts";
import { archiveAndDeliver } from "./documents.ts";
import type { SheetKind } from "./documents.ts";
import { buildPreparationPdf, buildStatementPdf } from "./pdf.ts";
import { getSupport } from "./support.ts";
import type { Support } from "./support.ts";

type Send = (mail: Mail) => Promise<void>;

const SIGNATURE: string[] = [`Pour toute question : ${FARM.phone} ou ${FARM.email}`, `${FARM.name}, ${FARM.owner}`];

/**
 * Write the email that brings the preparation sheet.
 *
 * Args :
 * reservation (Reservation): supported visit.
 * hasInvoice (boolean): true when the invoice is attached.
 *
 * Return :
 * The email, without its PDF files (Mail)
 */
export function buildPreparationMail(reservation: Reservation, hasInvoice: boolean): Mail {
  const mail: Mail = composeMail(
    reservation.contact?.email ?? "",
    `Feuille de préparation - ${reservation.title}, ${formatDate(reservation.date)}`,
    [
      `Bonjour ${reservation.contact?.name ?? ""},`,
      "Votre visite est confirmée, avec le soutien de L'école à la ferme. " +
        `Vous trouvez en pièce jointe la feuille de préparation${hasInvoice ? " et la facture" : ""}.`,
      "Relisez le thème, les objectifs et le programme. Si vous souhaitez les changer, répondez à ce courriel.",
    ],
    listFacts(reservation),
    [
      `Adresse : ${FARM.street}, ${FARM.cityLabel}`,
      "Le lendemain de la visite, vous recevrez le décompte à compléter et à signer.",
      ...SIGNATURE,
    ],
    customerLink(reservation, "Voir ma réservation"),
  );
  return { ...mail, attachments: [calendarFile(reservation)] };
}

/**
 * Write the email that brings the statement to fill in after the visit.
 *
 * Args :
 * reservation (Reservation): visit that took place.
 *
 * Return :
 * The email, without its PDF file (Mail)
 */
export function buildStatementMail(reservation: Reservation): Mail {
  return composeMail(
    reservation.contact?.email ?? "",
    `Décompte à compléter - ${reservation.title}, ${formatDate(reservation.date)}`,
    [
      `Bonjour ${reservation.contact?.name ?? ""},`,
      "Merci pour votre visite. Vous trouvez en pièce jointe le décompte de L'école à la ferme.",
      "Imprimez-le, remplissez la partie « Enseignant-e », signez-le, puis renvoyez-le en répondant à ce courriel. La ferme complète ensuite sa partie.",
    ],
    [["Activité", reservation.title], ["Date", formatDate(reservation.date)], ["Établissement", reservation.group?.organisation ?? ""]],
    SIGNATURE,
  );
}

/**
 * Tell a school that the farm cannot give the support.
 *
 * Args :
 * reservation (Reservation): confirmed visit, at its full price.
 * replacedNumber (string | null): invoice already sent at the reduced price, null for a first answer.
 *
 * Return :
 * The email, without the PDF of the invoice (Mail)
 */
export function buildRefusalMail(reservation: Reservation, replacedNumber: string | null): Mail {
  return composeMail(
    reservation.contact?.email ?? "",
    `Soutien non accordé - ${reservation.title}, ${formatDate(reservation.date)}`,
    [
      `Bonjour ${reservation.contact?.name ?? ""},`,
      "Le soutien de L'école à la ferme n'est malheureusement pas possible pour votre visite. Votre réservation reste confirmée au prix habituel, et la facture est jointe à ce courriel.",
      ...(replacedNumber ? [`Elle remplace la facture ${replacedNumber}. Ne tenez plus compte de la feuille de préparation déjà reçue.`] : []),
      "Si ce prix ne vous convient pas, contactez-nous.",
    ],
    listFacts(reservation),
    SIGNATURE,
    customerLink(reservation, "Voir ma réservation"),
  );
}

/**
 * Remind the farm that a school waits for an answer.
 *
 * Args :
 * reservation (Reservation): visit whose support is not decided.
 * to (string): address of the farm.
 *
 * Return :
 * The email (Mail)
 */
export function buildRequestReminderMail(reservation: Reservation, to: string): Mail {
  return composeMail(
    to,
    `À traiter : soutien demandé par ${reservation.group?.organisation ?? "une école"}`,
    ["Cette école attend votre réponse. Elle ne reçoit ni sa facture ni sa feuille de préparation avant votre décision."],
    [["Contact", reservation.contact?.name ?? ""], ["Téléphone", reservation.contact?.phone ?? ""], ...listFacts(reservation)],
    [],
    { label: "Accepter ou refuser dans le panel", url: appUrl(`/admin/reservations/${reservation.publicId}`) },
  );
}

/**
 * Choose the sheet that a change makes wrong.
 *
 * Args :
 * support (Support | null): support of the visit.
 * reservation (Reservation): visit after the change.
 * now (Date): current instant.
 *
 * Return :
 * The sheet to send again, or null when none left or the next one will be right (SheetKind | null)
 */
export function findOutdatedSheet(support: Support | null, reservation: Reservation, now: Date): SheetKind | null {
  if (support?.status !== "accepted" || reservation.status !== "confirmed") return null;
  if (support.isStatementSent) return "statement";
  return reservation.date >= farmToday(now) ? "preparation" : null;
}

/**
 * Create a sheet from the current state of a visit.
 *
 * Args :
 * pool (Pool): database pool.
 * reservation (Reservation): supported visit.
 * support (Support): accepted support.
 * kind (SheetKind): which sheet.
 *
 * Return :
 * The PDF (Promise<Buffer>)
 */
async function buildSheet(pool: Pool, reservation: Reservation, support: Support, kind: SheetKind): Promise<Buffer> {
  if (kind === "preparation") return buildPreparationPdf(reservation, support.texts);
  const extraCents: number = (await getExtraLines(pool, reservation.id)).reduce((total, item) => total + item.amountCents, 0);
  return buildStatementPdf(reservation, { classCents: reservation.priceCents - extraCents, extraCents, cantonCents: support.cantonCents });
}

/**
 * Add a sheet to an email, send it and keep a copy. Without an email address, the copy waits to be printed.
 *
 * Args :
 * pool (Pool): database pool.
 * reservation (Reservation): supported visit.
 * support (Support): accepted support.
 * kind (SheetKind): which sheet.
 * mail (Mail): email to complete.
 * send (Send): sends the email.
 * now (Date): current instant.
 *
 * Return :
 * True when an email left (Promise<boolean>)
 */
export async function deliverSheet(
  pool: Pool, reservation: Reservation, support: Support, kind: SheetKind, mail: Mail, send: Send, now: Date = new Date(),
): Promise<boolean> {
  const pdf: Buffer = await buildSheet(pool, reservation, support, kind);
  const filename: string = `${kind === "preparation" ? "preparation" : "decompte"}-${reservation.date}.pdf`;
  await archiveAndDeliver(pool, reservation.id, kind, pdf, async () => {
    if (!mail.to) return;
    await send({ ...mail, attachments: [...(mail.attachments ?? []), { filename, content: pdf, contentType: "application/pdf" }] });
  }, now);
  return mail.to !== "";
}

/**
 * Send the preparation sheet of an accepted support, with the invoice when it is still to be paid.
 *
 * Args :
 * pool (Pool): database pool.
 * reservation (Reservation): confirmed visit.
 * send (Send): sends the email.
 * now (Date): current instant.
 *
 * Return :
 * True when an email left (Promise<boolean>)
 */
export async function sendPreparation(pool: Pool, reservation: Reservation, send: Send, now: Date = new Date()): Promise<boolean> {
  const support: Support | null = await getSupport(pool, reservation.id);
  if (support?.status !== "accepted") return false;
  const invoice: Invoice | null = await getInvoice(pool, reservation.id);
  const hasInvoice: boolean = invoice?.status === "issued" && (await getPayment(pool, reservation.id))?.status === "open";
  const mail: Mail = buildPreparationMail(reservation, hasInvoice);
  return deliverSheet(
    pool, reservation, support, "preparation",
    invoice && hasInvoice ? attachInvoice(mail, invoice, await buildInvoicePdf(invoice)) : mail, send, now,
  );
}

/**
 * Send the statement of a visit that took place.
 *
 * Args :
 * pool (Pool): database pool.
 * reservation (Reservation): confirmed visit.
 * send (Send): sends the email.
 * now (Date): current instant.
 *
 * Return :
 * True when an email left (Promise<boolean>)
 */
export async function sendStatement(pool: Pool, reservation: Reservation, send: Send, now: Date = new Date()): Promise<boolean> {
  const support: Support | null = await getSupport(pool, reservation.id);
  if (support?.status !== "accepted") return false;
  return deliverSheet(pool, reservation, support, "statement", buildStatementMail(reservation), send, now);
}
