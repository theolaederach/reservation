export type InvitationTextField = {
  label: string;
  maxLength: number;
  // Number of lines of the field in the panel
  rows?: number;
  // Words that the site replaces. The text must contain each of them
  variables?: string[];
};

type TextGroup = { title: string; fields: Record<string, InvitationTextField> };

/** Texts that the farm changes in the panel, in page order. The starting values are in the database. */
export const INVITATION_TEXT_GROUPS = [
  {
    title: "Avant du carton",
    fields: {
      card_title: { label: "Titre", maxLength: 60 },
      card_birthday: { label: "Phrase de l'anniversaire, avec l'âge", maxLength: 80, variables: ["{prénom}", "{âge}"] },
      card_birthday_no_age: { label: "Phrase de l'anniversaire, sans l'âge", maxLength: 80, variables: ["{prénom}"] },
      card_message: { label: "Message proposé au client, qui peut le changer", maxLength: 300, rows: 3 },
      card_guest: { label: "Ligne pour le prénom de l'invité", maxLength: 20 },
      card_date: { label: "Date", maxLength: 30 },
      card_time: { label: "Heure", maxLength: 30 },
      card_place: { label: "Lieu", maxLength: 30 },
      card_programme: { label: "Programme", maxLength: 40 },
      card_reply: { label: "Réponse", maxLength: 30 },
      card_reply_date: { label: "Date limite de réponse", maxLength: 40, variables: ["{date}"] },
      card_reply_phone: { label: "Téléphone de réponse", maxLength: 40, variables: ["{téléphone}"] },
      card_advice: { label: "Conseil", maxLength: 150 },
    },
  },
  {
    title: "Dos du carton",
    fields: {
      back_contact: { label: "Titre des coordonnées", maxLength: 30 },
      back_farm: { label: "Titre des activités", maxLength: 30 },
      back_activities: { label: "Activités, une par ligne (3 au maximum)", maxLength: 120, rows: 3 },
      back_map: { label: "Titre de la carte", maxLength: 40 },
      back_website: { label: "Site internet", maxLength: 80, variables: ["{site}"] },
    },
  },
  {
    title: "Pages du client",
    fields: {
      page_title: { label: "Titre du formulaire", maxLength: 60 },
      page_intro: { label: "Introduction du formulaire", maxLength: 400, rows: 3 },
      page_privacy: { label: "Information sur les données", maxLength: 300, rows: 2 },
      page_print: { label: "Conseils d'impression", maxLength: 400, rows: 3 },
      page_submit: { label: "Bouton du formulaire", maxLength: 40 },
      reservation_text: { label: "Phrase sur la page de la réservation", maxLength: 200, rows: 2 },
      reservation_button: { label: "Bouton sur la page de la réservation", maxLength: 40 },
    },
  },
  {
    title: "Courriels",
    fields: {
      mail_confirmation: { label: "Phrase dans la confirmation", maxLength: 300, rows: 2 },
      mail_moved: { label: "Phrase après un changement de date ou d'activité", maxLength: 300, rows: 2 },
      mail_button: { label: "Bouton", maxLength: 40 },
    },
  },
] as const satisfies TextGroup[];

type KeysOfUnion<T> = T extends unknown ? keyof T : never;
export type InvitationTextCode = KeysOfUnion<(typeof INVITATION_TEXT_GROUPS)[number]["fields"]>;
export type InvitationTexts = Record<InvitationTextCode, string>;

/** Every text with its code, without the groups. */
export const INVITATION_TEXT_FIELDS: [InvitationTextCode, InvitationTextField][] =
  INVITATION_TEXT_GROUPS.flatMap((group) => Object.entries(group.fields) as [InvitationTextCode, InvitationTextField][]);

/**
 * Replace the variables of a text in one pass, so a typed name that looks like a variable stays as it is.
 *
 * Args :
 * text (string): text of the farm.
 * values (Record<string, string>): value of each variable, with its braces.
 *
 * Return :
 * The completed text (string)
 */
export function fillText(text: string, values: Record<string, string>): string {
  return text.replace(/\{[^{}]+\}/g, (name) => (Object.hasOwn(values, name) ? values[name] : name));
}
