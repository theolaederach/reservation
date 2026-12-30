import { formatCount } from "../format.ts";
import type { Party } from "./pricing.ts";

/** How many adults must come with the children. */
export type AdultRule = {
  // Null when no adult is required
  childrenPerAdult: number | null;
  // Children that the farm looks after itself
  guidedChildren: number;
};

/**
 * Count the people under 18 of a group.
 *
 * Args :
 * party (Party): number of people per age band.
 *
 * Return :
 * The number of children, without the babies (number)
 */
export function countChildren(party: Party): number {
  return party.children + party.juniors + party.teens;
}

/**
 * Count the adults that must come with some children.
 *
 * Args :
 * children (number): children of the group.
 * rule (AdultRule): rule of the activity.
 *
 * Return :
 * The number of adults, 0 when the farm looks after everybody (number)
 */
export function getMinimumAdults(children: number, { childrenPerAdult, guidedChildren }: AdultRule): number {
  return childrenPerAdult ? Math.ceil(Math.max(0, children - guidedChildren) / childrenPerAdult) : 0;
}

/**
 * Check that enough adults come with the children.
 *
 * Args :
 * party (Party): number of people per age band.
 * rule (AdultRule): rule of the activity.
 *
 * Return :
 * True when the group is accepted (boolean)
 */
export function hasEnoughAdults(party: Party, rule: AdultRule): boolean {
  return party.adults >= getMinimumAdults(countChildren(party), rule);
}

/**
 * Explain the rule to a customer.
 *
 * Args :
 * rule (AdultRule): rule of the activity.
 *
 * Return :
 * One or two sentences, empty without a rule (string)
 */
export function describeAdultRule({ childrenPerAdult, guidedChildren }: AdultRule): string {
  if (!childrenPerAdult) return "";
  const other: string = guidedChildren > 0 ? "autre " : "";
  const share: string = childrenPerAdult === 1 ? `chaque ${other}enfant` : `${childrenPerAdult} ${other ? "autres " : ""}enfants`;
  const guided: string = guidedChildren > 0 ? `La ferme s'occupe de ${formatCount(guidedChildren, "enfant")}. ` : "";
  return `${guided}Il faut 1 adulte pour ${share}.`;
}
