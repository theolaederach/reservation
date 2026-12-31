import assert from "node:assert/strict";
import { test } from "node:test";
import { canAddOption, countPlaces, isProgrammeComplete, listProgrammes } from "../lib/booking/programmes.ts";
import type { Formula } from "../lib/booking/programmes.ts";

// 1, 2 and 3 go together, 4 fills the duration alone
const FORMULA: Formula = {
  durationMinutes: 120, requiredOptions: 2, info: null, offersGift: false, pairs: [[1, 2], [1, 3], [2, 3], [4, 4]], doubleIds: [],
};

test("a programme is complete with the right number of matching choices", () => {
  assert.ok(isProgrammeComplete(FORMULA, [2, 1]));
  assert.ok(isProgrammeComplete(FORMULA, [4]));
  for (const refused of [[], [1], [1, 4], [1, 2, 3], [9]]) assert.ok(!isProgrammeComplete(FORMULA, refused));
  assert.deepEqual(listProgrammes({ ...FORMULA, requiredOptions: 3 }), [[4], [1, 2, 3]]);
  // Every pair must match, not only the neighbours
  assert.deepEqual(listProgrammes({ ...FORMULA, requiredOptions: 3, pairs: [[1, 2], [2, 3]] }), []);
});

test("a choice is only offered when a complete programme can follow", () => {
  const programmes: number[][] = listProgrammes(FORMULA);
  assert.ok([1, 2, 3, 4].every((id) => canAddOption(programmes, [], id)));
  assert.ok(canAddOption(programmes, [1], 3));
  assert.ok(!canAddOption(programmes, [1], 4));
  assert.ok(!canAddOption(programmes, [4], 1));
  assert.ok(!canAddOption(programmes, [1, 2], 3));
});

test("a long choice takes two places", () => {
  // 5 is long and goes with 1 and 2, but not with 3
  const formula: Formula = { ...FORMULA, requiredOptions: 3, pairs: [[1, 2], [1, 3], [2, 3], [1, 5], [2, 5]], doubleIds: [5] };
  assert.equal(countPlaces(formula, [1, 5]), 3);
  assert.ok(isProgrammeComplete(formula, [5, 1]));
  for (const refused of [[5], [3, 5], [1, 2, 5], [1, 2]]) assert.ok(!isProgrammeComplete(formula, refused));
  const programmes: number[][] = listProgrammes(formula);
  assert.deepEqual(programmes, [[1, 2, 3], [1, 5], [2, 5]]);
  assert.ok(canAddOption(programmes, [5], 1) && !canAddOption(programmes, [5], 3) && !canAddOption(programmes, [1, 5], 2));
  // Filling two places alone needs the box of the choice alone
  assert.deepEqual(listProgrammes({ ...formula, requiredOptions: 2 }), [[1, 2], [1, 3], [2, 3]]);
  assert.deepEqual(listProgrammes({ ...formula, requiredOptions: 2, pairs: [[5, 5]] }), [[5]]);
});
