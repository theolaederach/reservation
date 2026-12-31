import { appUrl } from "../app-url.ts";
import type { Queryable } from "../booking/calendar.ts";
import type { Reservation } from "../booking/reservations.ts";
import { logger } from "../logger.ts";
import type { Mail } from "../mail/mailer.ts";
import { buildButton, escapeHtml, INVITATION_SPOT } from "../mail/reservation.ts";
import { hasInvitations } from "./content.ts";
import { getInvitationTexts } from "./gallery.ts";
import type { InvitationTexts } from "./texts.ts";

/**
 * Add the button that opens the invitations to an email.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * mail (Mail): email about the reservation.
 * reservation (Reservation): reservation of the party.
 * isChange (boolean): true when cards may already be printed with the former date.
 * now (Date): current time.
 *
 * Return :
 * The email, unchanged when the reservation has no invitations (Promise<Mail>)
 */
export async function attachInvitation(
  db: Queryable, mail: Mail, reservation: Reservation, isChange: boolean = false, now: Date = new Date(),
): Promise<Mail> {
  if (!mail.to || !hasInvitations(reservation, now)) return mail;
  try {
    const texts: InvitationTexts = await getInvitationTexts(db);
    const sentence: string = isChange ? texts.mail_moved : texts.mail_confirmation;
    const link = { label: texts.mail_button, url: appUrl(`/reservation/${reservation.publicId}/invitations`) };
    // A function, because "$" has a meaning in a replacement text
    const block = (): string => `<p>${escapeHtml(sentence)}</p>${buildButton(link)}`;
    return {
      ...mail,
      text: `${mail.text}\n\n${sentence}\n${link.label} : ${link.url}`,
      html: mail.html.replace(INVITATION_SPOT, block),
    };
  } catch (error) {
    // The button is also on the page of the reservation, so the email leaves without it
    logger.error("Invitations could not be added to the email", { error, publicId: reservation.publicId });
    return mail;
  }
}
