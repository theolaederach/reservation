import assert from "node:assert/strict";
import { test } from "node:test";
import { toNameKey, toPhoneKey } from "../lib/bans.ts";

test("names ignore case, accents, hyphens and word order", () => {
  for (const name of ["Jean-Marc Dupônt", "dupont jean marc", " DUPONT  Jean-Marc "]) assert.equal(toNameKey(name), "dupont jean marc");
  assert.notEqual(toNameKey("Jean Dupont"), toNameKey("Jeanne Dupont"));
  for (const name of ["", " - "]) assert.equal(toNameKey(name), null);
});

test("every spelling of a phone number gives the same key", () => {
  for (const phone of ["079 123 45 67", "+41 79 123 45 67", "0041791234567", "+41 (0)79 123 45 67", "0041 (0)79/123.45.67"]) {
    assert.equal(toPhoneKey(phone), "41791234567");
  }
  assert.equal(toPhoneKey("+33 6 12 34 56 78"), "33612345678");
  assert.equal(toPhoneKey(""), null);
});
