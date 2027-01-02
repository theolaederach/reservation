import { GIFTS } from "../booking/programmes.ts";
import { appUrl } from "../app-url.ts";
import { buildIcs } from "../booking/ics.ts";
import { describeGroupParty, isInvoiced } from "../booking/groups.ts";
import type { Party } from "../booking/pricing.ts";
import { getDueCents } from "../booking/reservations.ts";
import type { Reservation } from "../booking/reservations.ts";
import { FARM } from "../farm.ts";
import { formatDate, formatPrice, formatTime } from "../format.ts";
import { describeSupport } from "../school/rates.ts";
import { MAIL_BAND } from "./band.ts";
import type { Mail } from "./mailer.ts";

const PARTY_LABELS: Record<keyof Party, string> = {
  babies: "moins de 1 an", children: "enfants", juniors: "jeunes", teens: "adolescents", adults: "adultes",
};

/**
 * Make a text safe inside an HTML email.
 *
 * Args :
 * text (string): text that may come from a customer.
 *
 * Return :
 * The escaped text (string)
 */
export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Describe a group in one line.
 *
 * Args :
 * party (Party): number of people per age band.
 *
 * Return :
 * The description, such as "enfants : 2, adultes : 1" (string)
 */
export function describeParty(party: Party): string {
  return (Object.keys(PARTY_LABELS) as (keyof Party)[])
    .filter((band) => party[band] > 0)
    .map((band) => `${PARTY_LABELS[band]} : ${party[band]}`)
    .join(", ");
}

/**
 * List the facts of a reservation. With a voucher, the price is split between it and the customer.
 *
 * Args :
 * reservation (Reservation): reservation to describe.
 * amountLabel (string): label of the price.
 *
 * Return :
 * Pairs of label and value (string[][])
 */
export function listFacts(reservation: Reservation, amountLabel: string = "Montant payé"): string[][] {
  const facts: string[][] = [
    ["Activité", reservation.title],
    ["Date", formatDate(reservation.date)],
    ["Heure", `${formatTime(reservation.startMinute)} à ${formatTime(reservation.endMinute)}`],
    ["Groupe", isInvoiced(reservation.audience) ? describeGroupParty(reservation.party, reservation.audience) : describeParty(reservation.party)],
  ];
  const { group } = reservation;
  if (group) facts.push(["Établissement", `${group.organisation}, ${group.street}, ${group.postalCode} ${group.city}`]);
  if (group?.grades) facts.push(["Degrés", group.grades]);
  if (reservation.options.length > 0) facts.push(["Programme", reservation.options.join(", ")]);
  if (reservation.gift) facts.push(["Cadeau", GIFTS[reservation.gift]]);
  if (reservation.contact?.comment) facts.push(["Message", reservation.contact.comment]);
  const { voucher } = reservation;
  if (voucher) {
    facts.push(["Prix", formatPrice(reservation.priceCents)], [`Bon ${voucher.code}`, `- ${formatPrice(voucher.coveredCents)}`]);
  }
  if (group) facts.push(["Prix", formatPrice(reservation.priceCents)]);
  else facts.push([voucher ? "Payé en plus du bon" : amountLabel, formatPrice(getDueCents(reservation))]);
  const support: [string, string] | null = describeSupport(reservation.support);
  if (support) facts.push(support);
  return facts;
}

/**
 * Tell a customer with an activity voucher how to change the activity.
 *
 * Args :
 * reservation (Reservation): reservation of the customer.
 *
 * Return :
 * One paragraph, or none without such a voucher (string[])
 */
function explainActivityChange(reservation: Reservation): string[] {
  if (reservation.voucher?.kind !== "activity") return [];
  return [
    "Avec votre bon, vous pouvez encore changer pour une autre activité de même valeur, selon les disponibilités. " +
      `Prévenez la ferme avant votre visite, par courriel (${FARM.email}) ou par message (${FARM.phone}).`,
  ];
}

export type MailLink = { label: string; url: string };

/**
 * Link to the page where the customer manages a reservation.
 *
 * Args :
 * reservation (Reservation): reservation to open.
 * label (string): text of the link.
 *
 * Return :
 * The link (MailLink)
 */
export function customerLink(reservation: Reservation, label: string): MailLink {
  return { label, url: appUrl(`/reservation/${reservation.publicId}`) };
}

// Place kept in every email for the QR code of the ticket. A comment stays invisible when nothing replaces it
export const TICKET_SPOT = "<!--ticket-->";
// Same for the button of the invitations
export const INVITATION_SPOT = "<!--invitation-->";

/**
 * Write a link that looks like a button.
 *
 * Args :
 * link (MailLink): text and address.
 *
 * Return :
 * The HTML (string)
 */
export function buildButton({ label, url }: MailLink): string {
  return `<p><a href="${escapeHtml(url)}" style="display:inline-block;background:#503d42;color:#fff;padding:12px 20px;border-radius:6px">${escapeHtml(label)}</a></p>`;
}

/**
 * Put paragraphs and facts together as text and HTML.
 *
 * Args :
 * to (string): recipient.
 * subject (string): subject of the email.
 * intro (string[]): paragraphs before the facts.
 * facts (string[][]): pairs of label and value.
 * outro (string[]): paragraphs after the facts.
 * link (MailLink | undefined): main action, shown after the facts.
 *
 * Return :
 * The email (Mail)
 */
export function composeMail(
  to: string, subject: string, intro: string[], facts: string[][], outro: string[], link?: MailLink,
): Mail {
  const paragraph = (text: string): string => `<p>${escapeHtml(text)}</p>`;
  const rows: string = facts
    .map(
      ([label, value]) =>
        `<tr><th style="text-align:left;vertical-align:top;padding:6px 16px 6px 0">${escapeHtml(label)}</th>` +
        `<td style="padding:6px 0;white-space:pre-line">${escapeHtml(value)}</td></tr>`,
    )
    .join("");
  const button: string = link ? buildButton(link) : "";
  return {
    to,
    subject,
    text: [...intro, facts.map(([label, value]) => `${label} : ${value}`).join("\n"), ...(link ? [`${link.label} : ${link.url}`] : []), ...outro].join("\n\n"),
    html:
      `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#000">${MAIL_BAND}${intro.map(paragraph).join("")}` +
      `<table style="background:#e8f4d4;padding:12px 16px;width:100%">${rows}</table>${TICKET_SPOT}${button}${INVITATION_SPOT}${outro.map(paragraph).join("")}</div>`,
  };
}

/**
 * Create the calendar file attached to an email.
 *
 * Args :
 * reservation (Reservation): confirmed reservation.
 *
 * Return :
 * The attachment (object)
 */
export function calendarFile(reservation: Reservation): NonNullable<Mail["attachments"]>[number] {
  return {
    filename: "reservation.ics",
    content: buildIcs(reservation),
    contentType: "text/calendar; charset=utf-8; method=PUBLISH",
  };
}

/**
 * Write the confirmation sent to the customer, with the calendar file.
 *
 * Args :
 * reservation (Reservation): confirmed reservation.
 * isTest (boolean): true when the payment was simulated.
 * moveNoticeHours (number): hours before the activity when moves stop.
 * isDue (boolean): true when the customer pays at the farm.
 *
 * Return :
 * The email (Mail)
 */
export function buildConfirmationMail(
  reservation: Reservation, isTest: boolean, moveNoticeHours: number, isDue: boolean = false,
): Mail {
  const intro: string[] = [
    `Bonjour ${reservation.contact?.name ?? ""},`,
    isDue
      ? "Votre réservation est confirmée. Vous payez sur place."
      : getDueCents(reservation) === 0
        ? "Votre bon est accepté et votre réservation est confirmée."
        : "Votre paiement est validé et votre réservation est confirmée.",
  ];
  if (isTest) intro.push("MODE TEST : aucun montant n'a été débité.");
  const mail: Mail = composeMail(
    reservation.contact?.email ?? "",
    `${isTest ? "[TEST] " : ""}Réservation confirmée - ${reservation.title}, ${formatDate(reservation.date)}`,
    intro,
    listFacts(reservation, isDue ? "À payer sur place" : undefined),
    [
      `Adresse : ${FARM.street}, ${FARM.cityLabel}`,
      "Prévoyez des vêtements adaptés à la météo et des chaussures fermées.",
      `Vous pouvez déplacer votre réservation une fois, jusqu'à ${moveNoticeHours} h avant l'activité. Ensuite, ou en cas d'absence, le montant n'est pas remboursé${reservation.voucher ? " et le bon est perdu" : ""}.`,
      ...explainActivityChange(reservation),
      `Pour toute question : ${FARM.phone} ou ${FARM.email}`,
      `${FARM.name}, ${FARM.owner}`,
    ],
    customerLink(reservation, "Voir ou déplacer ma réservation"),
  );
  return { ...mail, attachments: [calendarFile(reservation)] };
}

/**
 * Write the reminder sent to the customer before the activity.
 *
 * Args :
 * reservation (Reservation): confirmed reservation.
 * isTest (boolean): true when the payment was simulated.
 * isDue (boolean): true when the customer pays at the farm.
 * moveNoticeHours (number | null): hours before the activity when moves stop, null when no move is possible.
 *
 * Return :
 * The email (Mail)
 */
export function buildReminderMail(
  reservation: Reservation, isTest: boolean, isDue: boolean, moveNoticeHours: number | null,
): Mail {
  const canMove: boolean = moveNoticeHours !== null;
  return composeMail(
    reservation.contact?.email ?? "",
    `${isTest ? "[TEST] " : ""}Rappel - ${reservation.title}, ${formatDate(reservation.date)} à ${formatTime(reservation.startMinute)}`,
    [`Bonjour ${reservation.contact?.name ?? ""},`, "Votre activité à la ferme approche. Voici un rappel de votre réservation."],
    listFacts(reservation, isDue ? "À payer sur place" : "Montant de la réservation"),
    [
      `Adresse : ${FARM.street}, ${FARM.cityLabel}`,
      "Prévoyez des vêtements adaptés à la météo et des chaussures fermées.",
      ...(canMove ? [`Vous pouvez encore déplacer votre réservation, jusqu'à ${moveNoticeHours} h avant l'activité.`] : []),
      ...explainActivityChange(reservation),
      `Pour toute question : ${FARM.phone} ou ${FARM.email}`,
      `${FARM.name}, ${FARM.owner}`,
    ],
    customerLink(reservation, canMove ? "Voir ou déplacer ma réservation" : "Voir ma réservation"),
  );
}

/**
 * Write the notification sent to the farm.
 *
 * Args :
 * reservation (Reservation): confirmed reservation.
 * to (string): address of the farm.
 * isTest (boolean): true when the payment was simulated.
 *
 * Return :
 * The email (Mail)
 */
export function buildFarmMail(reservation: Reservation, to: string, isTest: boolean): Mail {
  const contact = reservation.contact;
  const needsAnswer: boolean = reservation.support?.status === "requested";
  const mail: Mail = composeMail(
    to,
    `${isTest ? "[TEST] " : ""}${needsAnswer ? "À traiter : soutien demandé" : "Nouvelle réservation"} - ${reservation.title}, ${formatDate(reservation.date)} à ${formatTime(reservation.startMinute)}`,
    [
      "Une nouvelle réservation est confirmée.",
      ...(needsAnswer ? ["Cette classe demande le soutien de L'école à la ferme. Sa facture et sa feuille de préparation attendent votre réponse."] : []),
    ],
    [["Client", contact?.name ?? ""], ["Courriel", contact?.email ?? ""], ["Téléphone", contact?.phone ?? ""], ...listFacts(reservation)],
    [],
    needsAnswer ? { label: "Accepter ou refuser dans le panel", url: appUrl(`/admin/reservations/${reservation.publicId}`) } : undefined,
  );
  return { ...mail, replyTo: contact?.email };
}

/**
 * Warn the farm about money received for a slot that is no longer reserved.
 *
 * Args :
 * reservation (Reservation): released reservation.
 * to (string): address of the farm.
 *
 * Return :
 * The email (Mail)
 */
export function buildOrphanPaymentMail(reservation: Reservation, to: string): Mail {
  return composeMail(
    to,
    "À traiter : paiement reçu sans réservation",
    ["Un paiement est arrivé après la libération du créneau. Contactez le client pour fixer une autre date ou le rembourser."],
    [["Client", reservation.contact?.name ?? ""], ["Courriel", reservation.contact?.email ?? ""], ["Téléphone", reservation.contact?.phone ?? ""], ...listFacts(reservation)],
    [],
  );
}

export type ChangeNotice =
  | { kind: "moved"; isByCustomer: boolean }
  | { kind: "postponed"; until: string }
  | { kind: "activity_changed" }
  | { kind: "group_changed" }
  // The code when the farm lets the customer use the voucher again
  | { kind: "cancelled"; returnedCode?: string; keepsInvoice?: boolean }
  | { kind: "refunded"; amountCents: number; isOnline: boolean; isCancelled: boolean; returnedCode?: string };

/**
 * Tell a customer that a voucher works again.
 *
 * Args :
 * code (string | undefined): code of the voucher, undefined when it was not given back.
 *
 * Return :
 * One sentence, or an empty text (string)
 */
function explainReturn(code: string | undefined): string {
  return code ? ` Votre bon ${code} peut de nouveau être utilisé.` : "";
}

/**
 * Tell the customer about a change of their reservation.
 *
 * Args :
 * reservation (Reservation): reservation after the change.
 * notice (ChangeNotice): what changed.
 *
 * Return :
 * The email (Mail)
 */
export function buildChangeMail(reservation: Reservation, notice: ChangeNotice): Mail {
  let title: string;
  let message: string;
  switch (notice.kind) {
    case "moved":
      title = "Réservation déplacée";
      message = notice.isByCustomer
        ? "Votre nouvelle date est enregistrée."
        : "La ferme a déplacé votre réservation. Voici la nouvelle date.";
      break;
    case "postponed":
      title = "Activité à replacer";
      message =
        "Nous devons malheureusement annuler votre activité à la date ci-dessous. Votre réservation reste valable : " +
        (reservation.group
          ? "contactez la ferme pour fixer une autre date. Ne payez pas encore la facture, une nouvelle suivra."
          : `choisissez une autre date, jusqu'au ${formatDate(notice.until)}.`);
      break;
    case "activity_changed":
      title = "Activité modifiée";
      message = "La ferme a changé l'activité de votre réservation, comme convenu. Voici les nouvelles informations.";
      break;
    case "group_changed":
      title = "Réservation modifiée";
      message = "La ferme a corrigé votre réservation. Voici les nouvelles informations.";
      break;
    case "cancelled":
      title = "Réservation annulée";
      message = `Votre réservation est annulée.${explainReturn(notice.returnedCode)}`;
      if (reservation.group) message += notice.keepsInvoice ? " La facture reste due, comme prévu par nos conditions." : " Si une facture était ouverte, ne la payez pas.";
      break;
    case "refunded":
      title = "Remboursement";
      message = notice.isOnline
        ? `Nous avons demandé le remboursement de ${formatPrice(notice.amountCents)} sur votre moyen de paiement. Il peut prendre quelques jours.`
        : `La ferme a enregistré un remboursement de ${formatPrice(notice.amountCents)}.`;
      if (notice.isCancelled) message += ` Votre réservation est annulée.${explainReturn(notice.returnedCode)}`;
      break;
  }
  const mail: Mail = composeMail(
    reservation.contact?.email ?? "",
    `${title} - ${reservation.title}, ${formatDate(reservation.date)}`,
    [`Bonjour ${reservation.contact?.name ?? ""},`, message],
    listFacts(reservation, "Montant de la réservation"),
    [`Pour toute question : ${FARM.phone} ou ${FARM.email}`, `${FARM.name}, ${FARM.owner}`],
    customerLink(reservation, notice.kind === "postponed" && !reservation.group ? "Choisir une nouvelle date" : "Voir ma réservation"),
  );
  return notice.kind === "moved" || notice.kind === "activity_changed" ? { ...mail, attachments: [calendarFile(reservation)] } : mail;
}

/**
 * Tell the farm that a customer chose another date.
 *
 * Args :
 * reservation (Reservation): reservation after the move.
 * to (string): address of the farm.
 * previous (object): date and start before the move.
 *
 * Return :
 * The email (Mail)
 */
export function buildFarmMoveMail(
  reservation: Reservation, to: string, previous: { date: string; startMinute: number },
): Mail {
  const contact = reservation.contact;
  const mail: Mail = composeMail(
    to,
    `Réservation déplacée - ${reservation.title}, ${formatDate(reservation.date)} à ${formatTime(reservation.startMinute)}`,
    ["Un client a choisi une nouvelle date."],
    [
      ["Ancienne date", `${formatDate(previous.date)} à ${formatTime(previous.startMinute)}`],
      ["Client", contact?.name ?? ""], ["Courriel", contact?.email ?? ""], ["Téléphone", contact?.phone ?? ""],
      ...listFacts(reservation, "Montant de la réservation"),
    ],
    [],
    { label: "Ouvrir dans le panel", url: appUrl(`/admin/reservations/${reservation.publicId}`) },
  );
  return { ...mail, replyTo: contact?.email || undefined };
}

export type CalendarConflict = {
  publicId: string;
  title: string;
  date: string;
  startMinute: number;
  endMinute: number;
  customer: string;
  event: string;
};

/**
 * Warn the farm about reservations overlapped by events of its calendar.
 *
 * Args :
 * conflicts (CalendarConflict[]): reservations and the event that overlaps each one.
 * to (string): address of the farm.
 *
 * Return :
 * The email (Mail)
 */
export function buildCalendarConflictMail(conflicts: CalendarConflict[], to: string): Mail {
  return composeMail(
    to,
    `À vérifier : ${conflicts.length} réservation(s) sur une période bloquée`,
    ["Un événement de votre agenda recouvre une ou plusieurs réservations. Elles restent valables : déplacez-les ou annulez-les si nécessaire."],
    conflicts.map((conflict) => [
      `${formatDate(conflict.date)}, ${formatTime(conflict.startMinute)} à ${formatTime(conflict.endMinute)}`,
      [
        `${conflict.title}${conflict.customer && ` - ${conflict.customer}`}`,
        `Événement : ${conflict.event || "sans titre"}`,
        appUrl(`/admin/reservations/${conflict.publicId}`),
      ].join("\n"),
    ]),
    [],
    { label: "Ouvrir l'agenda du panel", url: appUrl("/admin/agenda") },
  );
}
