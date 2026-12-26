import { buildIcs } from "../booking/ics.ts";
import type { Party } from "../booking/pricing.ts";
import type { Reservation } from "../booking/reservations.ts";
import { FARM } from "../farm.ts";
import { formatDate, formatPrice, formatTime } from "../format.ts";
import type { Mail } from "./mailer.ts";

const PARTY_LABELS: Record<keyof Party, string> = {
  babies: "moins de 1 an", children: "enfants", teens: "adolescents", adults: "adultes", seniors: "seniors",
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
function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * List the facts of a reservation.
 *
 * Args :
 * reservation (Reservation): reservation to describe.
 *
 * Return :
 * Pairs of label and value (string[][])
 */
function listFacts(reservation: Reservation): string[][] {
  const group: string = (Object.keys(PARTY_LABELS) as (keyof Party)[])
    .filter((band) => reservation.party[band] > 0)
    .map((band) => `${PARTY_LABELS[band]} : ${reservation.party[band]}`)
    .join(", ");
  const facts: string[][] = [
    ["Activité", reservation.title],
    ["Date", formatDate(reservation.date)],
    ["Heure", `${formatTime(reservation.startMinute)} à ${formatTime(reservation.endMinute)}`],
    ["Groupe", group],
  ];
  if (reservation.options.length > 0) facts.push(["Programme", reservation.options.join(", ")]);
  if (reservation.contact?.comment) facts.push(["Message", reservation.contact.comment]);
  facts.push(["Montant payé", formatPrice(reservation.priceCents)]);
  return facts;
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
 *
 * Return :
 * The email (Mail)
 */
function composeMail(to: string, subject: string, intro: string[], facts: string[][], outro: string[]): Mail {
  const paragraph = (text: string): string => `<p>${escapeHtml(text)}</p>`;
  const rows: string = facts
    .map(
      ([label, value]) =>
        `<tr><th style="text-align:left;vertical-align:top;padding:6px 16px 6px 0">${label}</th>` +
        `<td style="padding:6px 0;white-space:pre-line">${escapeHtml(value)}</td></tr>`,
    )
    .join("");
  return {
    to,
    subject,
    text: [...intro, facts.map(([label, value]) => `${label} : ${value}`).join("\n"), ...outro].join("\n\n"),
    html:
      `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#000">${intro.map(paragraph).join("")}` +
      `<table style="background:#e8f4d4;padding:12px 16px;width:100%">${rows}</table>${outro.map(paragraph).join("")}</div>`,
  };
}

/**
 * Write the confirmation sent to the customer, with the calendar file.
 *
 * Args :
 * reservation (Reservation): confirmed reservation.
 * isTest (boolean): true when the payment was simulated.
 *
 * Return :
 * The email (Mail)
 */
export function buildConfirmationMail(reservation: Reservation, isTest: boolean): Mail {
  const intro: string[] = [
    `Bonjour ${reservation.contact?.name ?? ""},`,
    "Votre paiement est validé et votre réservation est confirmée.",
  ];
  if (isTest) intro.push("MODE TEST : aucun montant n'a été débité.");
  const mail: Mail = composeMail(
    reservation.contact?.email ?? "",
    `${isTest ? "[TEST] " : ""}Réservation confirmée - ${reservation.title}, ${formatDate(reservation.date)}`,
    intro,
    listFacts(reservation),
    [
      `Adresse : ${FARM.street}, ${FARM.city}`,
      "Prévoyez des vêtements adaptés à la météo et des chaussures fermées.",
      "Vous pouvez déplacer votre réservation une fois, jusqu'à 24 heures avant l'activité. Ensuite, ou en cas d'absence, le montant n'est pas remboursé.",
      `Pour toute question : ${FARM.phone} ou ${FARM.email}`,
      `${FARM.name}, ${FARM.owner}`,
    ],
  );
  return { ...mail, attachments: [{ filename: "reservation.ics", content: buildIcs(reservation), contentType: "text/calendar; charset=utf-8; method=PUBLISH" }] };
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
  const mail: Mail = composeMail(
    to,
    `${isTest ? "[TEST] " : ""}Nouvelle réservation - ${reservation.title}, ${formatDate(reservation.date)} à ${formatTime(reservation.startMinute)}`,
    ["Une nouvelle réservation est confirmée."],
    [["Client", contact?.name ?? ""], ["Courriel", contact?.email ?? ""], ["Téléphone", contact?.phone ?? ""], ...listFacts(reservation)],
    [],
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
