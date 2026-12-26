import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import sharp from "sharp";
import { RESERVED_SLUGS, validateRates, validateSlug } from "../lib/admin/activities.ts";
import { AdminError, readRates, readWeek } from "../lib/admin/forms.ts";
import { preparePhoto } from "../lib/admin/images.ts";
import { validateWeek } from "../lib/admin/settings.ts";
import type { Rate } from "../lib/booking/pricing.ts";

const RATE: Rate = {
  durationMinutes: 60, minPeople: 1, maxPeople: 4, maxChildren: null, baseCents: 8000, minimumCents: 0,
  includedChildren: 0, includedAdults: 0, extraChildCents: 0, extraAdultCents: 0, isDefault: false, notice: null,
};

/**
 * Build a form from a list of fields, in page order.
 *
 * Args :
 * fields ([string, string][]): names and values.
 *
 * Return :
 * The form (FormData)
 */
function toForm(fields: [string, string][]): FormData {
  const form = new FormData();
  for (const [name, value] of fields) form.append(name, value);
  return form;
}

test("every page of the site is a reserved address", async () => {
  const entries = await readdir(path.join(import.meta.dirname, "../app"), { withFileTypes: true });
  const folders: string[] = entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith("[")).map((entry) => entry.name);
  assert.deepEqual([...RESERVED_SLUGS].sort(), folders.sort());
});

test("addresses of activities are checked", () => {
  for (const slug of ["traite", "atelier-laine", "traite-2"]) validateSlug(slug);
  for (const slug of ["", "Traite", "été", "a/b", "-a", "a--b", "admin", "photos", "a".repeat(61)]) {
    assert.throws(() => validateSlug(slug), AdminError);
  }
});

test("rate lines keep their own default box after a line is removed", () => {
  const rates: Rate[] = readRates(toForm([
    ["rateKey", "0"], ["minPeople", "1"], ["maxPeople", "4"], ["duration", "60"], ["price", "80"], ["notice", ""],
    ["rateKey", "3"], ["minPeople", "5"], ["maxPeople", "10"], ["duration", "90"], ["price", "82,50"], ["notice", "Avec bottes"],
    ["isDefault", "3"],
  ]), false);
  assert.deepEqual(rates, [
    RATE,
    { ...RATE, minPeople: 5, maxPeople: 10, durationMinutes: 90, baseCents: 8250, isDefault: true, notice: "Avec bottes" },
  ]);
});

test("a group has one price and one default per duration", () => {
  validateRates([RATE, { ...RATE, durationMinutes: 90 }, { ...RATE, minPeople: 5, maxPeople: 10 }]);
  const refused: Rate[][] = [
    [RATE, { ...RATE, minPeople: 4, maxPeople: 10 }],
    [{ ...RATE, isDefault: true }, { ...RATE, durationMinutes: 90, isDefault: true }],
    [{ ...RATE, baseCents: 0 }],
    [{ ...RATE, baseCents: NaN }],
    [{ ...RATE, minPeople: 5 }],
    [{ ...RATE, maxChildren: NaN }],
    [{ ...RATE, extraAdultCents: NaN }],
    [{ ...RATE, durationMinutes: 0 }],
  ];
  for (const rates of refused) assert.throws(() => validateRates(rates), AdminError);
});

test("weeks are read by day and checked", () => {
  const week = readWeek(toForm([
    ["start1", "10:00"], ["end1", "12:00"], ["start1", ""], ["end1", ""], ["start7", "13:30"], ["end7", "18:30"],
  ]));
  assert.deepEqual([week.length, week[0], week[6]], [7, [{ start: 600, end: 720 }], [{ start: 810, end: 1110 }]]);
  validateWeek(week);
  assert.throws(() => validateWeek(readWeek(toForm([["start1", "10:00"], ["end1", ""]]))), AdminError);
  assert.throws(() => validateWeek([[{ start: 600, end: 720 }, { start: 700, end: 800 }]]), AdminError);
  assert.throws(() => validateWeek([[], []]), AdminError);
});

test("photos are shrunk, straightened and cleaned, other files are refused", async () => {
  const source: Buffer = await sharp({ create: { width: 3000, height: 1500, channels: 3, background: "green" } })
    .withExif({ IFD0: { Copyright: "secret" } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const result = await sharp(await preparePhoto(source)).metadata();
  assert.deepEqual([result.format, result.width, result.height, result.exif], ["webp", 800, 1600, undefined]);
  await assert.rejects(preparePhoto(Buffer.from("not a photo")), AdminError);
  await assert.rejects(preparePhoto(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')), AdminError);
  await assert.rejects(preparePhoto(new Uint8Array(10_000_001)), AdminError);
});
