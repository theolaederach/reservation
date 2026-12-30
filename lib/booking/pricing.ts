export type Party = {
  babies: number;
  children: number;
  juniors: number;
  teens: number;
  adults: number;
};

export type AgeCode = keyof Party;

// Youngest first
export const AGE_CODES: AgeCode[] = ["babies", "children", "juniors", "teens", "adults"];

export type FamilyPrices = {
  thirdChildCents: number;
  // From the fourth child
  nextChildCents: number;
};

export type Rate = {
  durationMinutes: number;
  minPeople: number;
  maxPeople: number;
  maxChildren: number | null;
  baseCents: number;
  minimumCents: number;
  includedChildren: number;
  includedAdults: number;
  extraChildCents: number;
  extraAdultCents: number;
  // Only for a price per family: extraChildCents then applies to the first two children
  family?: FamilyPrices;
  isDefault: boolean;
  // Most programme choices, no limit when missing
  maxOptions?: number;
  notice: string | null;
};

export type Quote = {
  durationMinutes: number;
  priceCents: number;
  isDefault: boolean;
  notice: string | null;
};

/**
 * Check that every count of a group is a whole number, zero or more.
 *
 * Args :
 * party (Party): number of people per age band.
 *
 * Return :
 * True when the group is usable (boolean)
 */
export function isValidParty(party: Party): boolean {
  return AGE_CODES.map((code) => party[code]).every(
    (count) => Number.isSafeInteger(count) && count >= 0 && count <= 1000,
  );
}

/**
 * Count the people who pay. Babies under one year old never count.
 *
 * Args :
 * party (Party): number of people per age band.
 *
 * Return :
 * The size of the group (number)
 */
export function countPeople(party: Party): number {
  return party.children + party.juniors + party.teens + party.adults;
}

/**
 * Check that nobody in a group belongs to an age band refused by the activity.
 *
 * Args :
 * party (Party): number of people per age band.
 * excludedAges (AgeCode[]): age bands that cannot book the activity.
 *
 * Return :
 * True when everybody can take part (boolean)
 */
export function isPartyAllowed(party: Party, excludedAges: AgeCode[]): boolean {
  return excludedAges.every((code) => party[code] === 0);
}

/**
 * Count the people of a family who pay. The included adults are free only when they come with a child.
 *
 * Args :
 * rate (Rate): rate with a price per family.
 * children (number): children of 1 year or more.
 * adults (number): adults.
 *
 * Return :
 * The children and adults who pay ({ children: number; adults: number })
 */
function getFamilyPayers(rate: Rate, children: number, adults: number): { children: number; adults: number } {
  return { children, adults: children > 0 ? Math.max(0, adults - rate.includedAdults) : adults };
}

/**
 * Compute the price of a family: the more children, the cheaper the next one.
 *
 * Args :
 * rate (Rate): rate that contains the adult and first child prices.
 * prices (FamilyPrices): prices from the third child.
 * payers (object): children and adults who pay.
 *
 * Return :
 * The amount in centimes (number)
 */
function getFamilyCents(rate: Rate, prices: FamilyPrices, payers: { children: number; adults: number }): number {
  const { children, adults } = payers;
  return Math.min(children, 2) * rate.extraChildCents
    + (children > 2 ? prices.thirdChildCents : 0)
    + Math.max(0, children - 3) * prices.nextChildCents
    + adults * rate.extraAdultCents;
}

/**
 * List the durations and prices available to a group.
 *
 * Args :
 * rates (Rate[]): rates of the activity.
 * party (Party): number of people per age band.
 *
 * Return :
 * One quote per available duration, shortest first (Quote[])
 */
export function getQuotes(rates: Rate[], party: Party): Quote[] {
  if (!isValidParty(party)) return [];
  const people: number = countPeople(party);
  const adults: number = party.adults;
  const children: number = people - adults;

  return rates
    .filter((rate) => {
      // The limits of a family rate leave out the free adults
      const payers = rate.family ? getFamilyPayers(rate, children, adults) : { children, adults };
      const count: number = payers.children + payers.adults;
      return count >= rate.minPeople && count <= rate.maxPeople;
    })
    .filter((rate) => rate.maxChildren === null || children <= rate.maxChildren)
    .map((rate) => {
      const extraChildren: number = Math.max(0, children - rate.includedChildren);
      const extraAdults: number = Math.max(0, adults - rate.includedAdults);
      const total: number = rate.family
        ? rate.baseCents + getFamilyCents(rate, rate.family, getFamilyPayers(rate, children, adults))
        : rate.baseCents + extraChildren * rate.extraChildCents + extraAdults * rate.extraAdultCents;
      return {
        durationMinutes: rate.durationMinutes,
        priceCents: Math.max(rate.minimumCents, total),
        isDefault: rate.isDefault,
        notice: rate.notice,
      };
    })
    .sort((a, b) => a.durationMinutes - b.durationMinutes);
}
