import type { Reservation } from "../booking/reservations.ts";
import { farmToday, isValidDate, toInstant } from "../booking/time.ts";
import { isValidPhone } from "../booking/contact.ts";
import { toPrintable } from "../pdf.ts";
import { INVITATION_LIMITS, INVITATION_STYLES, PHOTOS_PER_CARD } from "./limits.ts";
import type { InvitationStyle } from "./limits.ts";

export type InvitationPhoto = {
  id: number;
  url: string;
  alt: string;
  // Choices of the reservation that this photo illustrates
  optionIds: number[];
};

export type InvitationContent = {
  style: InvitationStyle;
  childName: string;
  age: number | null;
  message: string;
  replyBefore: string | null;
  replyPhone: string;
  cards: number;
  photoIds: number[];
};

/** Refusal whose message can be shown to the customer as it is. */
export class InvitationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvitationError";
  }
}

/**
 * Tell whether the customer can create invitations for a reservation.
 *
 * Args :
 * reservation (object): state and date of the reservation.
 * now (Date): current time.
 *
 * Return :
 * True until the party starts (boolean)
 */
export function hasInvitations(
  { status, offersInvitations, date, startMinute }: Pick<Reservation, "status" | "offersInvitations" | "date" | "startMinute">,
  now: Date,
): boolean {
  return offersInvitations && status === "confirmed" && toInstant(date, startMinute) > now;
}

/**
 * Choose the photos ticked when the form opens: one per activity first, then the start of the gallery.
 *
 * Args :
 * photos (InvitationPhoto[]): gallery, photos of the programme first.
 *
 * Return :
 * The identifiers of the photos (number[])
 */
export function suggestPhotos(photos: InvitationPhoto[]): number[] {
  const chosen: InvitationPhoto[] = [];
  for (const photo of photos) {
    // A photo that shows nothing new waits for the second pass
    if (photo.optionIds.some((id) => !chosen.some((other) => other.optionIds.includes(id)))) chosen.push(photo);
  }
  return [...new Set([...chosen, ...photos])].slice(0, PHOTOS_PER_CARD).map((photo) => photo.id);
}

/**
 * Read one line of text sent by the browser.
 *
 * Args :
 * form (FormData): submitted form.
 * name (string): name of the field.
 *
 * Return :
 * The text that the PDF can print, empty when missing (string)
 */
function readPrintable(form: FormData, name: string): string {
  const value: FormDataEntryValue | null = form.get(name);
  return typeof value === "string" ? toPrintable(value) : "";
}

/**
 * Check what the customer wrote on the invitations.
 *
 * Args :
 * form (FormData): submitted form, which can hold anything.
 * reservation (object): date of the party.
 * photos (InvitationPhoto[]): gallery of the farm.
 * now (Date): current time.
 *
 * Return :
 * The content of the cards, a mistake throws an InvitationError (InvitationContent)
 */
export function readInvitation(
  form: FormData, reservation: Pick<Reservation, "date">, photos: InvitationPhoto[], now: Date,
): InvitationContent {
  const style: string = readPrintable(form, "style");
  if (!Object.hasOwn(INVITATION_STYLES, style)) throw new InvitationError("Choisissez un style de carton.");

  const childName: string = readPrintable(form, "childName").replace(/\s+/g, " ");
  if (!childName) throw new InvitationError("Indiquez le prénom de l'enfant fêté.");
  if (childName.length > INVITATION_LIMITS.childName) throw new InvitationError(`Le prénom dépasse ${INVITATION_LIMITS.childName} caractères.`);

  const ageText: string = readPrintable(form, "age");
  const age: number | null = ageText ? Number(ageText) : null;
  if (age !== null && !(/^\d{1,2}$/.test(ageText) && age >= 1)) {
    throw new InvitationError(`L'âge est un nombre entier de 1 à ${INVITATION_LIMITS.age}.`);
  }

  const message: string = readPrintable(form, "message");
  if (message.length > INVITATION_LIMITS.message) throw new InvitationError(`Le message dépasse ${INVITATION_LIMITS.message} caractères.`);

  const replyBefore: string | null = readPrintable(form, "replyBefore") || null;
  if (replyBefore !== null && !(isValidDate(replyBefore) && replyBefore >= farmToday(now) && replyBefore <= reservation.date)) {
    throw new InvitationError("La date limite de réponse va d'aujourd'hui au jour de la fête.");
  }
  const replyPhone: string = readPrintable(form, "replyPhone");
  if (replyPhone && (replyPhone.length > INVITATION_LIMITS.phone || !isValidPhone(replyPhone))) {
    throw new InvitationError("Le téléphone de réponse n'est pas valable.");
  }

  const cardsText: string = readPrintable(form, "cards");
  const cards: number = /^\d{1,2}$/.test(cardsText) ? Number(cardsText) : 0;
  if (cards < 1 || cards > INVITATION_LIMITS.cards) throw new InvitationError(`Choisissez de 1 à ${INVITATION_LIMITS.cards} cartons.`);

  const photoIds: number[] = [...new Set(form.getAll("photo").map(Number))];
  const expected: number = Math.min(PHOTOS_PER_CARD, photos.length);
  if (photoIds.length !== expected || !photoIds.every((id) => photos.some((photo) => photo.id === id))) {
    throw new InvitationError(`Choisissez ${expected} photos dans la galerie.`);
  }
  return { style: style as InvitationStyle, childName, age, message, replyBefore, replyPhone, cards, photoIds };
}

/**
 * Shorten the name of a programme choice for the card.
 *
 * Args :
 * label (string): name shown in the booking form, such as "Atelier laine (dès 7 ans)".
 *
 * Return :
 * The name without its last details (string)
 */
export function shortenOption(label: string): string {
  return label.replace(/\s*\([^()]*\)\s*$/, "") || label;
}
