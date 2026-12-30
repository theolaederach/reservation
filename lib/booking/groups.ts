import { formatCount } from "../format.ts";
import type { Party, Rate } from "./pricing.ts";

/** Who an activity is for. Schools and childcare groups pay later, with an invoice. */
export type Audience = "public" | "school" | "childcare";

export type GroupDetails = {
  organisation: string;
  street: string;
  postalCode: string;
  city: string;
  // Text wanted on the invoice, such as an order number
  reference: string;
  // School years, such as "5H, 6H". Empty for a childcare group
  grades: string;
};

export type GroupErrors = Partial<Record<keyof GroupDetails, string>>;

export const GRADES: string[] = Array.from({ length: 11 }, (_, index) => `${index + 1}H`);
export const EMPTY_GROUP: GroupDetails = { organisation: "", street: "", postalCode: "", city: "", reference: "", grades: "" };

/**
 * Tell if an audience books as an organisation and pays with an invoice.
 *
 * Args :
 * audience (Audience): audience of the activity.
 *
 * Return :
 * True for schools and childcare groups (boolean)
 */
export function isInvoiced(audience: Audience): boolean {
  return audience !== "public";
}

/**
 * Give the name of the children in a group.
 *
 * Args :
 * audience (Audience): audience of the activity.
 *
 * Return :
 * The singular noun, "élève" or "enfant" (string)
 */
export function getChildNoun(audience: Audience): string {
  return audience === "school" ? "élève" : "enfant";
}

/**
 * Count the adults that a group needs.
 *
 * Args :
 * children (number): children of the group.
 * childrenPerAdult (number | null): most children per adult, null when one adult is enough.
 *
 * Return :
 * The number of adults, at least 1 (number)
 */
export function getRequiredAdults(children: number, childrenPerAdult: number | null): number {
  return childrenPerAdult ? Math.max(1, Math.ceil(children / childrenPerAdult)) : 1;
}

/**
 * Check that a group only contains children and enough adults.
 *
 * Args :
 * party (Party): children in "children", adults in "adults".
 * childrenPerAdult (number | null): most children per adult, null when one adult is enough.
 *
 * Return :
 * True when the group is accepted (boolean)
 */
export function isGroupPartyValid(party: Party, childrenPerAdult: number | null): boolean {
  // The ages are not asked, so the other bands must stay empty
  if (party.babies + party.juniors + party.teens > 0 || party.children < 1) return false;
  return party.adults >= getRequiredAdults(party.children, childrenPerAdult);
}

/**
 * Describe a school or childcare group in one line.
 *
 * Args :
 * party (Party): number of people.
 * audience (Audience): audience of the activity.
 *
 * Return :
 * The description, such as "22 élèves, 3 accompagnants" (string)
 */
export function describeGroupParty(party: Party, audience: Audience): string {
  const children: number = party.babies + party.children + party.juniors + party.teens;
  return `${formatCount(children, getChildNoun(audience))}, ${formatCount(party.adults, "accompagnant")}`;
}

/**
 * Find how many programme choices a duration allows.
 *
 * Args :
 * rates (Rate[]): rates of the activity.
 * durationMinutes (number): chosen duration.
 *
 * Return :
 * The limit, null when there is none (number | null)
 */
export function getMaxOptions(rates: Rate[], durationMinutes: number): number | null {
  return rates.find((rate) => rate.durationMinutes === durationMinutes)?.maxOptions ?? null;
}

/**
 * Clean the details of an organisation. Unknown school years are left out.
 *
 * Args :
 * details (object): raw form values, with one entry per ticked school year.
 *
 * Return :
 * The details without extra spaces (GroupDetails)
 */
export function normaliseGroup(details: Omit<GroupDetails, "grades"> & { grades: string[] }): GroupDetails {
  const clean = (text: string): string => text.trim().replace(/\s+/g, " ");
  return {
    organisation: clean(details.organisation), street: clean(details.street), postalCode: clean(details.postalCode),
    city: clean(details.city), reference: clean(details.reference),
    grades: GRADES.filter((grade) => details.grades.includes(grade)).join(", "),
  };
}

/**
 * Check the details of an organisation. The lengths are those of a Swiss QR bill.
 *
 * Args :
 * details (GroupDetails): normalised values.
 * audience (Audience): audience of the activity.
 *
 * Return :
 * One French message per invalid field, empty when all are valid (GroupErrors)
 */
export function validateGroup(details: GroupDetails, audience: Audience): GroupErrors {
  const errors: GroupErrors = {};
  const isBetween = (text: string, longest: number): boolean => text.length >= 2 && text.length <= longest;
  if (!isBetween(details.organisation, 70)) errors.organisation = "Indiquez le nom de l'établissement, en 70 caractères au maximum.";
  if (!isBetween(details.street, 70)) errors.street = "Indiquez la rue et le numéro, en 70 caractères au maximum.";
  if (!/^[1-9]\d{3}$/.test(details.postalCode)) errors.postalCode = "Indiquez un NPA suisse, par exemple 1580.";
  if (!isBetween(details.city, 35)) errors.city = "Indiquez la localité, en 35 caractères au maximum.";
  if (details.reference.length > 60) errors.reference = "Limitez la référence à 60 caractères.";
  if (audience === "school" && !details.grades) errors.grades = "Cochez au moins un degré.";
  return errors;
}
