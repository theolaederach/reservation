import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import type { Reservation } from "../lib/booking/reservations.ts";
import { AdminError } from "../lib/admin/forms.ts";
import { MAX_DOCUMENT_BYTES, prepareSignedFile } from "../lib/school/documents.ts";
import { buildRefusalMail } from "../lib/school/mails.ts";
import { buildPreparationPdf, buildStatementPdf } from "../lib/school/pdf.ts";
import { buildProgramme, describeSupport, quoteSupport } from "../lib/school/rates.ts";
import type { SupportRates } from "../lib/school/rates.ts";
import type { VisitTexts } from "../lib/school/support.ts";

const RATES: SupportRates = { day: { pupilCents: 1000, cantonCents: 30000 }, half: { pupilCents: 500, cantonCents: null } };
const VISIT: Reservation = {
  id: 1, activityId: 9, publicId: "11111111-1111-4111-8111-111111111111", status: "confirmed", userId: 1, priceCents: 20000, expiresAt: null,
  slug: "excursion-scolaire", title: "Excursion scolaire", isSession: false, audience: "school", offersInvitations: false,
  group: { organisation: "École de Payerne", street: "Rue du Collège 1", postalCode: "1530", city: "Payerne", reference: "", grades: "3H, 4H" },
  support: { status: "accepted", classCents: 20000, cantonCents: 30000, fullPriceCents: 50000 },
  date: "2027-07-09", startMinute: 540, endMinute: 840, party: { babies: 0, children: 14, juniors: 0, teens: 0, adults: 3 },
  options: [], endsAtClosing: false, gift: null, customerMoves: 0, calendarSequence: 0, rescheduleUntil: null, arrivedAt: null, voucher: null,
  contact: { name: "Camille Exemple", email: "camille@example.com", phone: "0791234567", comment: "" },
};
const TEXTS: VisitTexts = {
  theme: "La ferme et ses animaux", goals: "La ferme et ses animaux\nLe corps et ses besoins", programme: "Accueil\nPoneys",
  badWeather: "À décider ensemble.", clothing: "Chaussures fermées",
};
const countPages = (pdf: Buffer): number => pdf.toString("latin1").match(/\/Type \/Page\b/g)?.length ?? 0;

test("the class pays 10 CHF per pupil, for 20 pupils at least, and the canton adds its part", () => {
  assert.deepEqual(quoteSupport(RATES, 14, 300), { classCents: 20000, cantonCents: 30000 });
  assert.deepEqual(quoteSupport(RATES, 20, 240), { classCents: 20000, cantonCents: 30000 });
  assert.deepEqual(quoteSupport(RATES, 25, 300), { classCents: 25000, cantonCents: 30000 });
  // No amount is known for half a day
  assert.equal(quoteSupport(RATES, 14, 180), null);
});

test("the programme leaves out the advised school year", () => {
  assert.equal(buildProgramme("Accueil", ["Famille de la vache (dès la 3H)", "Alpagas"]), "Accueil\nFamille de la vache\nAlpagas");
  assert.ok(buildProgramme("Accueil", Array.from({ length: 30 }, () => "a".repeat(80))).length <= 1000);
});

test("a refused support is not mentioned", () => {
  assert.equal(describeSupport(null), null);
  assert.equal(describeSupport({ ...VISIT.support!, status: "refused" }), null);
  assert.match(describeSupport({ ...VISIT.support!, status: "requested" })![1], /200 CHF/);
});

test("a withdrawn support names the invoice it replaces", () => {
  process.env.APP_URL = "https://reservation.example.com";
  const visit: Reservation = { ...VISIT, support: { ...VISIT.support!, status: "refused" } };
  assert.match(buildRefusalMail(visit, "2027-0002").text, /remplace la facture 2027-0002/);
  assert.doesNotMatch(buildRefusalMail(visit, null).text, /remplace|feuille/);
});

test("every sheet fits on one page, even with the longest texts", async () => {
  const long = (length: number): string => "très long ".repeat(length).slice(0, length);
  const longTexts: VisitTexts = {
    theme: long(200), goals: long(300), programme: Array.from({ length: 40 }, () => long(24)).join("\n"), badWeather: long(200), clothing: long(150),
  };
  const longVisit: Reservation = {
    ...VISIT, contact: { ...VISIT.contact!, name: long(120), email: `${"a".repeat(240)}@example.com` },
    group: { ...VISIT.group!, organisation: long(70), street: long(70), city: long(35), grades: "1H, 2H, 3H, 4H, 5H, 6H, 7H, 8H, 9H, 10H, 11H" },
  };
  for (const [visit, texts] of [[VISIT, TEXTS], [longVisit, longTexts]] as const) {
    const sheets: Buffer[] = [
      await buildPreparationPdf(visit, texts),
      await buildStatementPdf(visit, { classCents: 20000, extraCents: 5050, cantonCents: 30000 }),
      await buildStatementPdf({ ...visit, endMinute: 720 }, { classCents: 10000, extraCents: 0, cantonCents: 20000 }),
    ];
    for (const pdf of sheets) {
      assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
      assert.equal(countPages(pdf), 1);
    }
  }
});

test("a signed sheet is a PDF or a photo, and nothing else", async () => {
  const pdf: Buffer = Buffer.from("%PDF-1.7 signed");
  assert.deepEqual(await prepareSignedFile(pdf), { mime: "application/pdf", data: pdf });
  const photo: Buffer = await sharp({ create: { width: 40, height: 60, channels: 3, background: "#ffffff" } }).png().toBuffer();
  const prepared = await prepareSignedFile(photo);
  assert.equal(prepared.mime, "image/jpeg");
  assert.equal((await sharp(prepared.data).metadata()).format, "jpeg");
  for (const file of [Buffer.from(""), Buffer.from("<html><script>alert(1)</script></html>"), Buffer.alloc(MAX_DOCUMENT_BYTES + 1)]) {
    await assert.rejects(prepareSignedFile(file), AdminError);
  }
});
