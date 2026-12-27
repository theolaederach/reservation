export type ContactFields = {
  name: string;
  email: string;
  phone: string;
  comment: string;
};

export type ContactErrors = Partial<Record<keyof ContactFields, string>>;

/**
 * Clean the details typed by a customer.
 *
 * Args :
 * fields (ContactFields): raw form values.
 *
 * Return :
 * The values without extra spaces, with the email in lower case (ContactFields)
 */
export function normaliseContact(fields: ContactFields): ContactFields {
  return {
    name: fields.name.trim().replace(/\s+/g, " "),
    email: fields.email.trim().toLowerCase(),
    phone: fields.phone.trim().replace(/\s+/g, " "),
    comment: fields.comment.trim(),
  };
}

/**
 * Check the form of an email address. Only a code sent to it proves that it exists.
 *
 * Args :
 * email (string): normalised address.
 *
 * Return :
 * True for exactly one complete address (boolean)
 */
export function isValidEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@,;<>"()]+@[^\s@,;<>"()]+\.[^\s@,;<>"()]{2,}$/.test(email);
}

/**
 * Check the form of a phone number, Swiss or foreign.
 *
 * Args :
 * phone (string): normalised number.
 *
 * Return :
 * True for a complete number (boolean)
 */
export function isValidPhone(phone: string): boolean {
  const digits: number = phone.replace(/\D/g, "").length;
  return /^\+?[\d ()./-]{1,29}$/.test(phone) && digits >= 9 && digits <= 15;
}

/**
 * Check the details of a customer.
 *
 * Args :
 * fields (ContactFields): normalised values.
 *
 * Return :
 * One French message per invalid field, empty when all are valid (ContactErrors)
 */
export function validateContact(fields: ContactFields): ContactErrors {
  const errors: ContactErrors = {};
  if (fields.name.length < 2 || fields.name.length > 120) errors.name = "Indiquez votre prénom et votre nom.";
  // The code sent to the address is the real check, this only catches typing mistakes
  if (!isValidEmail(fields.email)) {
    errors.email = "Indiquez une adresse complète, par exemple nom@exemple.ch.";
  }
  if (!isValidPhone(fields.phone)) {
    errors.phone = "Indiquez un numéro complet, par exemple 079 123 45 67.";
  }
  if (fields.comment.length > 1000) errors.comment = "Limitez votre message à 1000 caractères.";
  return errors;
}
