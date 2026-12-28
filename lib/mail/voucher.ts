import { appUrl } from "../app-url.ts";
import type { Queryable } from "../booking/calendar.ts";
import { FARM } from "../farm.ts";
import { formatDate, formatDuration, formatPrice } from "../format.ts";
import { logger } from "../logger.ts";
import type { Voucher } from "../vouchers/lookup.ts";
import { createVoucherPdf } from "../vouchers/printable.ts";
import type { Mail } from "./mailer.ts";
import { composeMail, describeParty } from "./reservation.ts";

/**
 * List the facts of a voucher.
 *
 * Args :
 * voucher (Voucher): voucher to describe.
 *
 * Return :
 * Pairs of label and value (string[][])
 */
function listVoucherFacts(voucher: Voucher): string[][] {
  const facts: string[][] = [["Code", voucher.code ?? ""]];
  if (voucher.activity && voucher.party && voucher.durationMinutes !== null) {
    facts.push(
      ["Activité", voucher.activity.title], ["Durée", formatDuration(voucher.durationMinutes)],
      ["Groupe", describeParty(voucher.party)],
    );
  } else {
    facts.push(["Réduction", formatPrice(voucher.valueCents)]);
  }
  if (voucher.expiresOn) facts.push(["Valable jusqu'au", formatDate(voucher.expiresOn)]);
  if (voucher.recipientMessage) facts.push(["Message", voucher.recipientMessage]);
  return facts;
}

/**
 * Write the email that gives the voucher to its buyer.
 *
 * Args :
 * voucher (Voucher): active voucher with an address.
 * pdf (Buffer | null): voucher to print, or null to send the code alone.
 *
 * Return :
 * The email (Mail)
 */
export function buildVoucherMail(voucher: Voucher, pdf: Buffer | null): Mail {
  const facts: string[][] = listVoucherFacts(voucher);
  if (voucher.origin === "online") facts.push(["Montant payé", formatPrice(voucher.valueCents)]);
  const mail: Mail = composeMail(
    voucher.contact?.email ?? "",
    `${voucher.isTest ? "[TEST] " : ""}Votre bon pour la ferme - ${voucher.activity?.title ?? formatPrice(voucher.valueCents)}`,
    [
      `Bonjour ${voucher.contact?.name ?? ""},`,
      voucher.origin === "online" ? "Votre paiement est validé. Voici votre bon." : "Voici votre bon pour la Ferme Les Biolles.",
      ...(voucher.isTest ? ["MODE TEST : aucun montant n'a été débité."] : []),
    ],
    facts,
    [
      ...(pdf ? ["Le bon à imprimer est joint à ce courriel, au format PDF. Imprimez-le en recto verso, en retournant la feuille sur le bord court."] : []),
      `Pour l'utiliser, saisissez le code sur ${appUrl("/bons")}, puis choisissez une date.`,
      "Gardez ce code pour vous et le bénéficiaire : la première personne qui le saisit peut l'utiliser.",
      "Le bon s'utilise en une seule fois. Il n'est pas remboursé.",
      `Pour toute question : ${FARM.phone} ou ${FARM.email}`,
      `${FARM.name}, ${FARM.owner}`,
    ],
    { label: "Voir et imprimer le bon", url: appUrl(`/bons/${voucher.publicId}`) },
  );
  return pdf ? { ...mail, attachments: [{ filename: "bon-ferme-les-biolles.pdf", content: pdf, contentType: "application/pdf" }] } : mail;
}

/**
 * Write the email of a voucher with its PDF. Without the PDF, the code must still reach the buyer.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * voucher (Voucher): active voucher with an address.
 *
 * Return :
 * The email (Promise<Mail>)
 */
export async function prepareVoucherMail(db: Queryable, voucher: Voucher): Promise<Mail> {
  let pdf: Buffer | null = null;
  try {
    pdf = await createVoucherPdf(db, voucher);
  } catch (error) {
    logger.error("Voucher PDF could not be attached", { error, publicId: voucher.publicId });
  }
  return buildVoucherMail(voucher, pdf);
}

/**
 * Tell the farm that a voucher was sold.
 *
 * Args :
 * voucher (Voucher): paid voucher.
 * to (string): address of the farm.
 *
 * Return :
 * The email (Mail)
 */
export function buildVoucherFarmMail(voucher: Voucher, to: string): Mail {
  const { contact } = voucher;
  const mail: Mail = composeMail(
    to,
    `${voucher.isTest ? "[TEST] " : ""}Bon vendu - ${voucher.activity?.title ?? ""}, ${formatPrice(voucher.valueCents)}`,
    ["Un bon a été acheté en ligne."],
    [
      ["Client", contact?.name ?? ""], ["Courriel", contact?.email ?? ""], ["Téléphone", contact?.phone ?? ""],
      ...listVoucherFacts(voucher), ...(voucher.farmNote ? [["Remarque pour la ferme", voucher.farmNote]] : []),
      ["Montant payé", formatPrice(voucher.valueCents)],
    ],
    [],
    { label: "Ouvrir dans le panel", url: appUrl(`/admin/bons/${voucher.publicId}`) },
  );
  return { ...mail, replyTo: contact?.email || undefined };
}
