export type Party = {
  babies: number;
  children: number;
  teens: number;
  adults: number;
  seniors: number;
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
  isDefault: boolean;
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
  return [party.babies, party.children, party.teens, party.adults, party.seniors].every(
    (count) => Number.isSafeInteger(count) && count >= 0 && count <= 1000,
  );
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
  // Babies under one year old never count
  const children: number = party.children + party.teens;
  const adults: number = party.adults + party.seniors;
  const people: number = children + adults;

  return rates
    .filter((rate) => people >= rate.minPeople && people <= rate.maxPeople)
    .filter((rate) => rate.maxChildren === null || children <= rate.maxChildren)
    .map((rate) => {
      const extraChildren: number = Math.max(0, children - rate.includedChildren);
      const extraAdults: number = Math.max(0, adults - rate.includedAdults);
      const total: number = rate.baseCents + extraChildren * rate.extraChildCents + extraAdults * rate.extraAdultCents;
      return {
        durationMinutes: rate.durationMinutes,
        priceCents: Math.max(rate.minimumCents, total),
        isDefault: rate.isDefault,
        notice: rate.notice,
      };
    })
    .sort((a, b) => a.durationMinutes - b.durationMinutes);
}
