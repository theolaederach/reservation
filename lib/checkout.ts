import { refresh } from "next/cache";
import { requestLoginCode, verifyLoginCode } from "./auth/login-codes";
import type { CodeRequestResult } from "./auth/login-codes";
import type { Customer } from "./auth/sessions";
import { normaliseContact, validateContact } from "./booking/contact";
import { EMPTY_GROUP, isInvoiced, normaliseGroup, validateGroup } from "./booking/groups";
import type { Audience, GroupDetails, GroupErrors } from "./booking/groups";
import type { ContactErrors, ContactFields } from "./booking/contact";
import { BookingError } from "./booking/errors";
import { getVisitorHash } from "./current-visitor";
import { getPool } from "./db/pool";
import { FARM } from "./farm";
import { logger } from "./logger";
import { buildLoginCodeMail } from "./mail/login-code";
import { isAddressRefused, sendMail } from "./mail/mailer";
import { getCurrentCustomer, startSession } from "./session-cookie";

export type ContactState = {
  errors: ContactErrors & GroupErrors & { terms?: string };
  message: string;
  values: ContactFields & { group: GroupDetails; support: boolean; newsletter: boolean; terms: boolean };
};

export type CodeState = {
  message: string;
  isError: boolean;
};

/** What a customer is about to pay: a held slot or a voucher. */
export type CheckoutItem = {
  // Address already saved, null before the first step
  email: string | null;
  save: (contact: ContactFields, wantsNewsletter: boolean, group: GroupDetails | null, wantsSupport: boolean) => Promise<void>;
  // Links the item to the customer who owns the address, and returns their identifier
  attach: (email: string) => Promise<number>;
};

/** Finds the item of this browser, null when it expired. */
type FindItem = () => Promise<CheckoutItem | null>;

/** Decides whether to turn a customer away, with the message to show, or null to go on. */
type Refuse = (contact: ContactFields) => Promise<string | null>;

const REFUSED_ADDRESS = "Cette adresse n'accepte pas nos courriels. Vérifiez-la, puis réessayez.";

const CODE_MESSAGES: Record<CodeRequestResult, string> = {
  sent: "Un nouveau code a été envoyé.",
  too_soon: "Attendez une minute avant de demander un nouveau code.",
  too_many: "Trop de codes ont été demandés pour cette adresse. Réessayez dans une heure.",
  visitor_limit: `Trop de codes ont été demandés depuis votre connexion. Réessayez dans une heure ou appelez la ferme au ${FARM.phone}.`,
};

/**
 * Read one text field of a form.
 *
 * Args :
 * form (FormData): submitted form.
 * name (string): field name.
 *
 * Return :
 * The text, empty when it is missing or not a text (string)
 */
function readText(form: FormData, name: string): string {
  const value: FormDataEntryValue | null = form.get(name);
  return typeof value === "string" ? value : "";
}

/**
 * Read the organisation of a school or a childcare group.
 *
 * Args :
 * form (FormData): submitted form.
 *
 * Return :
 * The normalised details (GroupDetails)
 */
export function readGroup(form: FormData): GroupDetails {
  return normaliseGroup({
    organisation: readText(form, "organisation"), street: readText(form, "street"), postalCode: readText(form, "postalCode"),
    city: readText(form, "city"), reference: readText(form, "reference"),
    grades: form.getAll("grades").filter((grade) => typeof grade === "string"),
  });
}

/**
 * Send a login code by email.
 *
 * Args :
 * email (string): normalised address.
 *
 * Return :
 * "sent", or the reason why no code was sent (Promise<CodeRequestResult>)
 */
async function sendCode(email: string): Promise<CodeRequestResult> {
  return requestLoginCode(getPool(), email, await getVisitorHash(), (code) => sendMail(buildLoginCodeMail(email, code)));
}

/**
 * Save the customer's details, then send a code unless this address is already signed in.
 *
 * Args :
 * form (FormData): submitted form.
 * findItem (FindItem): finds what the customer is about to pay.
 * expiredMessage (string): message when it no longer exists.
 * refuse (Refuse | undefined): decides whether to turn the customer away.
 * audience (Audience): schools and childcare groups also give their organisation.
 *
 * Return :
 * The messages and values to show again (Promise<ContactState>)
 */
export async function processContact(
  form: FormData, findItem: FindItem, expiredMessage: string, refuse?: Refuse, audience: Audience = "public",
): Promise<ContactState> {
  const contact: ContactFields = normaliseContact({
    name: readText(form, "name"),
    email: readText(form, "email"),
    phone: readText(form, "phone"),
    comment: readText(form, "comment"),
  });
  const terms: boolean = form.get("terms") === "on";
  const newsletter: boolean = form.get("newsletter") === "on";
  const group: GroupDetails = isInvoiced(audience) ? readGroup(form) : EMPTY_GROUP;
  const support: boolean = audience === "school" && form.get("support") === "on";
  const values = { ...contact, group, support, terms, newsletter };
  const errors: ContactState["errors"] = {
    ...validateContact(contact), ...(isInvoiced(audience) && validateGroup(group, audience)),
  };
  if (!terms) errors.terms = "Acceptez les conditions pour continuer.";
  if (Object.keys(errors).length > 0) return { errors, message: "", values };

  try {
    // Checked before the item, which a refusal may delete: a new attempt then shows the same message
    const refusal: string | null = refuse ? await refuse(contact) : null;
    if (refusal !== null) return { errors: {}, message: refusal, values };
    const item: CheckoutItem | null = await findItem();
    if (!item) return { errors: {}, message: expiredMessage, values };
    const customer: Customer | null = await getCurrentCustomer();

    if (customer?.email === contact.email) {
      await item.save(contact, newsletter, isInvoiced(audience) ? group : null, support);
      await item.attach(contact.email);
    } else {
      const result: CodeRequestResult = await sendCode(contact.email);
      if (result === "too_many" || result === "visitor_limit") return { errors: {}, message: CODE_MESSAGES[result], values };
      // "too_soon" means a code was sent less than a minute ago and still works
      await item.save(contact, newsletter, isInvoiced(audience) ? group : null, support);
    }
  } catch (error) {
    if (error instanceof BookingError) return { errors: {}, message: expiredMessage, values };
    if (isAddressRefused(error)) return { errors: { email: REFUSED_ADDRESS }, message: "", values };
    logger.error("Contact details could not be processed", { error });
    return { errors: {}, message: "Le code n'a pas pu être envoyé. Réessayez dans quelques instants.", values };
  }
  refresh();
  return { errors: {}, message: "", values };
}

/**
 * Check the code, then sign the customer in and link the item to them.
 *
 * Args :
 * form (FormData): submitted form.
 * findItem (FindItem): finds what the customer is about to pay.
 * expiredMessage (string): message when it no longer exists.
 *
 * Return :
 * The message to show (Promise<CodeState>)
 */
export async function processCode(form: FormData, findItem: FindItem, expiredMessage: string): Promise<CodeState> {
  const code: string = readText(form, "code").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { message: "Le code contient 6 chiffres.", isError: true };
  try {
    const item: CheckoutItem | null = await findItem();
    if (!item?.email) return { message: expiredMessage, isError: true };
    if (!(await verifyLoginCode(getPool(), item.email, code))) {
      return { message: "Ce code est faux ou n'est plus valable. Après 5 essais, demandez un nouveau code.", isError: true };
    }
    await startSession(await item.attach(item.email));
  } catch (error) {
    if (error instanceof BookingError) return { message: expiredMessage, isError: true };
    logger.error("Code verification failed", { error });
    return { message: "Le code n'a pas pu être vérifié. Réessayez dans quelques instants.", isError: true };
  }
  refresh();
  return { message: "", isError: false };
}

/**
 * Send another code to the address already typed.
 *
 * Args :
 * findItem (FindItem): finds what the customer is about to pay.
 * expiredMessage (string): message when it no longer exists.
 *
 * Return :
 * The message to show (Promise<CodeState>)
 */
export async function processResend(findItem: FindItem, expiredMessage: string): Promise<CodeState> {
  try {
    const item: CheckoutItem | null = await findItem();
    if (!item?.email) return { message: expiredMessage, isError: true };
    const result: CodeRequestResult = await sendCode(item.email);
    return { message: CODE_MESSAGES[result], isError: result !== "sent" };
  } catch (error) {
    if (isAddressRefused(error)) return { message: REFUSED_ADDRESS, isError: true };
    logger.error("Code could not be sent again", { error });
    return { message: "Le code n'a pas pu être envoyé. Réessayez dans quelques instants.", isError: true };
  }
}
