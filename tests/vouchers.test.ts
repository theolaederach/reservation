import assert from "node:assert/strict";
import { test } from "node:test";
import type { Party, Rate } from "../lib/booking/pricing.ts";
import type { Reservation } from "../lib/booking/reservations.ts";
import { buildConfirmationMail, buildReminderMail } from "../lib/mail/reservation.ts";
import { createVoucherCode, normaliseVoucherCode } from "../lib/vouchers/codes.ts";
import type { Voucher } from "../lib/vouchers/lookup.ts";
import { toPrintable } from "../lib/pdf.ts";
import { buildVoucherPdf } from "../lib/vouchers/pdf.ts";
import { getCreditCents, splitPrice } from "../lib/vouchers/pricing.ts";
import { getVoucherExpiry } from "../lib/vouchers/purchase.ts";

const PARTY: Party = { babies: 0, children: 2, juniors: 0, teens: 0, adults: 2 };
const RATE: Rate = {
  durationMinutes: 60, minPeople: 1, maxPeople: 4, maxChildren: null, baseCents: 8000, minimumCents: 0,
  includedChildren: 0, includedAdults: 0, extraChildCents: 0, extraAdultCents: 0, isDefault: true, notice: null,
};

test("codes are random, readable and accept any spelling", () => {
  const codes: Set<string> = new Set(Array.from({ length: 1000 }, createVoucherCode));
  assert.equal(codes.size, 1000);
  for (const code of codes) assert.match(code, /^([2-9A-HJKMNP-Z]{4}-){2}[2-9A-HJKMNP-Z]{4}$/);
  assert.equal(normaliseVoucherCode(" abcd efgh-jkmn "), "ABCD-EFGH-JKMN");
  for (const text of ["", "ABCD-EFGH", "ABCD-EFGH-JKM0", "ABCD-EFGH-JKMN-PQRS", "'; DROP--"]) assert.equal(normaliseVoucherCode(text), null);
});

test("an activity voucher guarantees its formula when prices change", () => {
  const voucher = { valueCents: 8000, durationMinutes: 60, party: PARTY };
  assert.equal(getCreditCents(voucher, [RATE]), 8000);
  assert.equal(getCreditCents(voucher, [{ ...RATE, baseCents: 9000 }]), 9000);
  assert.equal(getCreditCents(voucher, [{ ...RATE, baseCents: 7000 }]), 8000);
  // The formula may have disappeared since the purchase
  assert.equal(getCreditCents(voucher, []), 8000);
  assert.equal(getCreditCents({ valueCents: 2000, durationMinutes: null, party: null }, [RATE]), 2000);
});

test("extras are paid and a smaller price gives nothing back", () => {
  assert.deepEqual(splitPrice(8000, 8000), { coveredCents: 8000, dueCents: 0, lostCents: 0 });
  assert.deepEqual(splitPrice(12000, 8000), { coveredCents: 8000, dueCents: 4000, lostCents: 0 });
  assert.deepEqual(splitPrice(6000, 8000), { coveredCents: 6000, dueCents: 0, lostCents: 2000 });
});

test("vouchers last two years, in farm time", () => {
  assert.equal(getVoucherExpiry(new Date("2027-01-11T09:00:00Z")), "2029-01-11");
  assert.equal(getVoucherExpiry(new Date("2026-12-31T23:30:00Z")), "2029-01-01");
});

test("only customers with an activity voucher read that the activity can change", () => {
  process.env.APP_URL ??= "http://localhost:3000";
  const reservation: Reservation = {
    id: 1, activityId: 1, publicId: "abc", status: "confirmed", userId: 1, priceCents: 12000, expiresAt: null, slug: "visite",
    title: "Visite", isSession: false, audience: "public", offersInvitations: false, group: null, support: null, date: "2027-07-16", startMinute: 600, endMinute: 660, party: PARTY, options: [], endsAtClosing: false, gift: null, customerMoves: 0,
    calendarSequence: 0, rescheduleUntil: null, arrivedAt: null, contact: { name: "Marie", email: "marie@example.com", phone: "0791234567", comment: "" },
    voucher: { publicId: "v", code: "ABCD-EFGH-JKMN", kind: "activity", coveredCents: 8000, valueCents: 8000, isReturned: false },
  };
  const read = (item: Reservation): string[] =>
    [buildConfirmationMail(item, false, 4).text, buildReminderMail(item, false, false, 4).text];
  for (const text of read(reservation)) {
    assert.match(text, /autre activité de même valeur/);
    assert.match(text, /Prix : 120 CHF\nBon ABCD-EFGH-JKMN : - 80 CHF\nPayé en plus du bon : 40 CHF/);
  }
  const discount: Reservation = { ...reservation, voucher: { ...reservation.voucher!, kind: "discount" } };
  for (const text of [...read(discount), ...read({ ...reservation, voucher: null })]) assert.doesNotMatch(text, /même valeur/);
});

test("the printed text keeps French and drops what the fonts cannot draw", () => {
  assert.equal(toPrintable("Été à Noël, cœur « ça » – l’alpaga… 5 €"), "Été à Noël, cœur « ça » – l’alpaga… 5 €");
  assert.equal(toPrintable("Bravo 🎉👨‍👩‍👧 Šárka !\r\nÀ bientôt"), "Bravo Sárka !\nÀ bientôt");
});

test("every voucher fits on one sheet with two sides", async () => {
  process.env.APP_URL ??= "http://localhost:3000";
  const voucher: Voucher = {
    id: 1, publicId: "v", code: "ABCD-EFGH-JKMN", kind: "activity", status: "active", origin: "online", isDisabled: false,
    isTest: false, valueCents: 8000, activity: { id: 1, slug: "visite", title: "Visite", summary: "Des animaux.", photoUrl: null, isVisible: true },
    durationMinutes: 60, party: PARTY, userId: 1, contact: null, recipientMessage: "Joyeux anniversaire 🎉", farmNote: "",
    expiresOn: "2029-01-11", draftExpiresAt: null, createdAt: new Date("2027-01-11T09:00:00Z"), usedBy: null,
  };
  const cases: Voucher[] = [
    voucher,
    { ...voucher, isTest: true, recipientMessage: "m\n".repeat(150), activity: { ...voucher.activity!, title: "Titre ".repeat(25), summary: "Résumé ".repeat(60) } },
    { ...voucher, recipientMessage: "W".repeat(300) },
    { ...voucher, kind: "discount", activity: null, durationMinutes: null, party: null, recipientMessage: "" },
  ];
  for (const item of cases) {
    const pdf: string = (await buildVoucherPdf(item, null)).toString("latin1");
    assert.match(pdf, /^%PDF-/);
    assert.equal(pdf.match(/\/Type \/Page\b/g)?.length, 2);
  }
});
