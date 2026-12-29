import { randomInt } from "node:crypto";

// Without 0, O, 1, I and L, which look alike on paper
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_LENGTH = 12;

/**
 * Group the characters of a code by four, so it is easier to copy.
 *
 * Args :
 * text (string): characters without separators.
 *
 * Return :
 * The code, such as "ABCD-EFGH-JKMN" (string)
 */
function groupCode(text: string): string {
  return (text.match(/.{4}/g) ?? []).join("-");
}

/**
 * Create a random voucher code. About 59 bits, so guessing one is hopeless.
 *
 * Return :
 * The code, such as "ABCD-EFGH-JKMN" (string)
 */
export function createVoucherCode(): string {
  return groupCode(Array.from({ length: CODE_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join(""));
}

/**
 * Read a code typed by a person: spaces, dashes and lower case do not matter.
 *
 * Args :
 * typed (string): text to read.
 *
 * Return :
 * The code as it is stored, or null when it cannot be one (string | null)
 */
export function normaliseVoucherCode(typed: string): string | null {
  const text: string = typed.toUpperCase().replace(/[\s-]/g, "");
  return text.length === CODE_LENGTH && [...text].every((letter) => ALPHABET.includes(letter)) ? groupCode(text) : null;
}
