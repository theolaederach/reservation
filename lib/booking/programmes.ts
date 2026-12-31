export type Gift = "keyring" | "honey";

/** What one duration of an activity offers. */
export type Formula = {
  durationMinutes: number;
  // Number of places in a complete programme, null when the customer chooses freely
  requiredOptions: number | null;
  info: string | null;
  offersGift: boolean;
  // Choices that fit together. The same choice twice fills the duration alone
  pairs: [number, number][];
  // Long choices that take two places in the programme
  doubleIds: number[];
};

// New reservations only receive the honey, the key ring was a choice of the first ones
export const GIFTS: Record<Gift, string> = {
  keyring: "Porte-clés en crochet",
  honey: "Pot de miel de 250 ml",
};
export const MAX_REQUIRED_OPTIONS = 4;

/**
 * Tell if two choices fit together. The same choice twice asks if it fills the duration alone.
 *
 * Args :
 * formula (Formula): formula of the chosen duration.
 * a (number): identifier of a choice.
 * b (number): identifier of a choice.
 *
 * Return :
 * True when the pair is allowed (boolean)
 */
export function arePaired(formula: Formula, a: number, b: number): boolean {
  return formula.pairs.some(([first, second]) => (first === a && second === b) || (first === b && second === a));
}

/**
 * List the choices offered by a formula.
 *
 * Args :
 * formula (Formula): formula of the chosen duration.
 *
 * Return :
 * The identifiers, each one once (number[])
 */
export function listOffered(formula: Formula): number[] {
  return [...new Set(formula.pairs.flat())];
}

/**
 * Count the places taken by some choices. A long choice takes two of them.
 *
 * Args :
 * formula (Formula): formula of the chosen duration.
 * optionIds (number[]): choices to count, without duplicates.
 *
 * Return :
 * The number of places (number)
 */
export function countPlaces(formula: Formula, optionIds: number[]): number {
  return optionIds.length + optionIds.filter((id) => formula.doubleIds.includes(id)).length;
}

/**
 * Check that a programme fills its duration without exceeding it.
 *
 * Args :
 * formula (Formula): formula of the chosen duration.
 * optionIds (number[]): chosen programme, without duplicates.
 *
 * Return :
 * True when the programme can be booked (boolean)
 */
export function isProgrammeComplete(formula: Formula, optionIds: number[]): boolean {
  if (optionIds.length === 1) return arePaired(formula, optionIds[0], optionIds[0]);
  return countPlaces(formula, optionIds) === formula.requiredOptions
    && optionIds.every((id, index) => optionIds.slice(index + 1).every((other) => arePaired(formula, id, other)));
}

/**
 * List every complete programme of a formula.
 *
 * Args :
 * formula (Formula): formula of the chosen duration.
 *
 * Return :
 * The programmes, as lists of identifiers (number[][])
 */
export function listProgrammes(formula: Formula): number[][] {
  const offered: number[] = listOffered(formula);
  const programmes: number[][] = offered.filter((id) => arePaired(formula, id, id)).map((id) => [id]);
  const size: number = formula.requiredOptions ?? 0;
  if (size < 2) return programmes;

  const extend = (chosen: number[], from: number): void => {
    const places: number = countPlaces(formula, chosen);
    if (places >= size) {
      // A choice that fills the duration alone is already in the list
      if (places === size && chosen.length > 1) programmes.push(chosen);
      return;
    }
    for (let index: number = from; index < offered.length; index += 1) {
      if (chosen.every((id) => arePaired(formula, id, offered[index]))) extend([...chosen, offered[index]], index + 1);
    }
  };
  extend([], 0);
  return programmes;
}

/**
 * Tell if a choice can join a programme that is not finished.
 *
 * Args :
 * programmes (number[][]): complete programmes of the formula.
 * chosen (number[]): choices already made.
 * optionId (number): choice to add.
 *
 * Return :
 * True when a complete programme contains them all (boolean)
 */
export function canAddOption(programmes: number[][], chosen: number[], optionId: number): boolean {
  return programmes.some((programme) => [...chosen, optionId].every((id) => programme.includes(id)));
}
