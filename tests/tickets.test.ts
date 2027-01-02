import assert from "node:assert/strict";
import { test } from "node:test";
import jsQR from "jsqr";
import QRCode from "qrcode";
import sharp from "sharp";
import type { Reservation } from "../lib/booking/reservations.ts";
import { formatInstant } from "../lib/format.ts";
import { getTicketUrl, hasTicket, readTicket } from "../lib/tickets/code.ts";
import { buildTicketPdf } from "../lib/tickets/pdf.ts";

process.env.APP_URL ??= "http://localhost:3000";

const PUBLIC_ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const RESERVATION: Reservation = {
  id: 1, activityId: 1, publicId: PUBLIC_ID, status: "confirmed", userId: 1, priceCents: 12000, expiresAt: null, slug: "visite",
  title: "Visite", isSession: false, audience: "public", offersInvitations: false, group: null, support: null, date: "2027-07-16", startMinute: 600, endMinute: 660,
  party: { babies: 0, children: 2, juniors: 0, teens: 0, adults: 2 }, options: [], endsAtClosing: false, gift: null, customerMoves: 0, calendarSequence: 0,
  rescheduleUntil: null, arrivedAt: null, voucher: null,
  contact: { name: "Marie", email: "marie@example.com", phone: "0791234567", comment: "" },
};

test("a scanned code is a ticket, a voucher or something else", () => {
  assert.deepEqual(readTicket(getTicketUrl(PUBLIC_ID)), { kind: "reservation", publicId: PUBLIC_ID });
  assert.deepEqual(readTicket("https://reservation.fermelesbiolles.ch/bons#code=ABCD-EFGH-JKMN"), { kind: "voucher" });
  for (const text of ["", "Bonjour", PUBLIC_ID, "https://example.com/", "https://example.com/reservation/1", `https://example.com/reservation/${PUBLIC_ID}/billet`]) {
    assert.deepEqual(readTicket(text), { kind: "unknown" });
  }
});

test("the camera library reads the QR code of a ticket", async () => {
  const image: Buffer = await QRCode.toBuffer(getTicketUrl(PUBLIC_ID), { margin: 2, width: 400 });
  const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data, getTicketUrl(PUBLIC_ID));
});

test("only confirmed reservations without an invoice have a ticket", () => {
  assert.equal(hasTicket(RESERVATION), true);
  assert.equal(hasTicket({ status: "cancelled", audience: "public" }), false);
  assert.equal(hasTicket({ status: "confirmed", audience: "school" }), false);
});

test("every ticket fits on one page, even with long texts", async () => {
  const long: string = "Très long texte avec des mots ".repeat(20);
  const photo: Buffer = await sharp({ create: { width: 40, height: 60, channels: 3, background: "#a3d252" } }).png().toBuffer();
  const cases: Reservation[] = [
    RESERVATION,
    { ...RESERVATION, title: long, options: [long], contact: { ...RESERVATION.contact!, name: long } },
    { ...RESERVATION, voucher: { publicId: "v", code: "ABCD-EFGH-JKMN", kind: "activity", coveredCents: 8000, valueCents: 8000, isReturned: false } },
  ];
  for (const reservation of cases) {
    for (const image of [photo, null]) {
      const pdf: string = (await buildTicketPdf(reservation, { photoUrl: null, isDue: true, isTest: true }, image)).toString("latin1");
      assert.match(pdf, /^%PDF-/);
      assert.equal(pdf.match(/\/Type \/Page\b/g)?.length, 1);
    }
  }
});

test("an arrival is written in the farm's time", () => {
  assert.equal(formatInstant(new Date("2027-01-15T09:05:00Z")), "vendredi 15 janvier 2027 à 10h05");
});
