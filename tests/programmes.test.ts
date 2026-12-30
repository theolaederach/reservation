import assert from "node:assert/strict";
import { test } from "node:test";
import { canAddOption, isGift, isProgrammeComplete, listProgrammes } from "../lib/booking/programmes.ts";
import type { Formula } from "../lib/booking/programmes.ts";

// 1, 2 and 3 go together, 4 fills the duration alone
const FORMULA: Formula = {
  durationMinutes: 120, requiredOptions: 2, info: null, offersGift: false, pairs: [[1, 2], [1, 3], [2, 3], [4, 4]],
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

test("only the known gifts are accepted", () => {
  assert.ok(isGift("keyring") && isGift("honey"));
  assert.ok(!isGift("toString") && !isGift(null) && !isGift(1));
});
