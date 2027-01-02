import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import mysql from "mysql2/promise";
import type { Pool, RowDataPacket } from "mysql2/promise";
import {
  createActivity, deleteActivity, getEditableActivity, getPhoto, saveAdultRule, saveAges, saveOptionDetails, saveOptionPhoto, saveOptions, savePhoto, saveProgrammes, saveRates, setActivityVisibility,
  updateActivityTexts,
} from "../lib/admin/activities.ts";
import type { ActivityTexts } from "../lib/admin/activities.ts";
import { AdminError } from "../lib/admin/forms.ts";
import {
  addGalleryPhoto, listGallery, listLinkableOptions, removeGalleryPhoto, saveInvitationTexts, updateGalleryPhoto,
} from "../lib/admin/invitations.ts";
import { getInvitationTexts, listInvitationPhotos } from "../lib/invitations/gallery.ts";
import { attachInvitation } from "../lib/invitations/mail.ts";
import type { InvitationTexts } from "../lib/invitations/texts.ts";
import { cancelPeriod, listAffected } from "../lib/admin/cancellation.ts";
import type { CancelledPeriod } from "../lib/admin/cancellation.ts";
import { getCancellationTemplate, getWeek, saveDelays, saveInvoiceAccount, saveWeek } from "../lib/admin/settings.ts";
import {
  addBlock, addClosure, countReservations, getLastCalendarRead, listEntries, listOnlineBlocks, removeEntry, saveSpecialPeriod,
} from "../lib/admin/calendar.ts";
import {
  cancelReservation, changeActivity, correctGroup, createByAdmin, getPayment, listEquivalentFormulas, listReservations, markPaidOnSite, moveByAdmin, postponeByFarm, refundPayment,
} from "../lib/admin/reservations.ts";
import type { ManualBooking, Payment } from "../lib/admin/reservations.ts";
import {
  createVoucher, getVoucherPayment, listVouchers, refundVoucher, setVoucherDisabled, updateVoucher,
} from "../lib/admin/vouchers.ts";
import type { ManualVoucher, VoucherView } from "../lib/admin/vouchers.ts";
import { cancelArrival, recordArrival, scanTicket } from "../lib/admin/tickets.ts";
import type { ScanResult } from "../lib/admin/tickets.ts";
import {
  changeAdminPassword, createAdminAccount, deleteAdminAccount, listAdminAccounts, resetAdminPassword, setMainAdminPassword,
} from "../lib/auth/admin-accounts.ts";
import { checkAdminCredentials, getSessionAdmin, openAdminSession } from "../lib/auth/admin.ts";
import { addSession, getFamilyRate, getSessionActivity, removeSession, saveFamilyRate, saveSessionNote } from "../lib/admin/sessions.ts";
import type { FamilyRate } from "../lib/admin/sessions.ts";
import { requestLoginCode, verifyLoginCode } from "../lib/auth/login-codes.ts";
import { forgetVisitors } from "../lib/auth/visitor.ts";
import { createCustomerSession, deleteSession, getSessionCustomer } from "../lib/auth/sessions.ts";
import {
  createBan, deleteBan, findBan, getBannedMessage, listBannedUpcoming, listBans, saveBannedMessage,
} from "../lib/bans.ts";
import type { Ban, Identity } from "../lib/bans.ts";
import { getAvailability, getAvailableStarts, getSettings } from "../lib/booking/calendar.ts";
import { listProgrammes } from "../lib/booking/programmes.ts";
import type { Formula } from "../lib/booking/programmes.ts";
import { sendReminders } from "../lib/booking/reminders.ts";
import { getQuotes } from "../lib/booking/pricing.ts";
import type { Party, Rate } from "../lib/booking/pricing.ts";
import {
  attachCustomer, createHold, getActiveHold, getRates, getReservation, listCustomerReservations, lockForPayment, moveByCustomer, releaseHold, saveContact,
  settlePayment,
} from "../lib/booking/reservations.ts";
import { EMPTY_GROUP, normaliseGroup, validateGroup } from "../lib/booking/groups.ts";
import type { GroupDetails } from "../lib/booking/groups.ts";
import { confirmWithInvoice, getInvoice, getPaymentReference, isUsableIban } from "../lib/invoices/invoices.ts";
import type { Invoice } from "../lib/invoices/invoices.ts";
import { buildInvoicePdf } from "../lib/invoices/pdf.ts";
import { sendInvoiceReminders } from "../lib/invoices/reminders.ts";
import type { HoldRequest } from "../lib/booking/reservations.ts";
import { listSessions, toPublicSessions } from "../lib/booking/sessions.ts";
import type { Session } from "../lib/booking/sessions.ts";
import type { Interval } from "../lib/booking/slots.ts";
import { listSpecialPeriods } from "../lib/booking/special-periods.ts";
import { datesOfMonth } from "../lib/booking/time.ts";
import { createCalendarClient } from "../lib/farm-calendar/caldav.ts";
import type { CalendarClient } from "../lib/farm-calendar/caldav.ts";
import { importBlocks } from "../lib/farm-calendar/import.ts";
import { syncCalendar } from "../lib/farm-calendar/sync.ts";
import { getActivity } from "../lib/content/activities.ts";
import { deleteExpiredData } from "../lib/db/cleanup.ts";
import { migrate } from "../lib/db/migrate.ts";
import { createPool } from "../lib/db/pool.ts";
import type { Mail } from "../lib/mail/mailer.ts";
import { buildChangeMail } from "../lib/mail/reservation.ts";
import { PaymentRefusedError } from "../lib/payments/mollie.ts";
import type { PaymentProvider } from "../lib/payments/mollie.ts";
import {
  createNewsletter, deleteNewsletter, getNewsletter, queueNewsletter, stopNewsletter, updateNewsletter,
} from "../lib/newsletter/newsletters.ts";
import { sendNewsletters } from "../lib/newsletter/send.ts";
import { countSubscribers, ensureCustomer, isSubscribed, setSubscription } from "../lib/newsletter/subscription.ts";
import {
  confirmGroup, confirmWithVoucher, processPendingPayments, startPayment, startVoucherPayment, syncPayment,
} from "../lib/payments/payments.ts";
import { findUsableVoucher, getVoucher } from "../lib/vouchers/lookup.ts";
import type { Voucher } from "../lib/vouchers/lookup.ts";
import { addSignedDocument, getDocument, listDocuments, removeSignedDocument } from "../lib/school/documents.ts";
import type { SchoolDocument } from "../lib/school/documents.ts";
import { findOutdatedSheet, sendStatement } from "../lib/school/mails.ts";
import { getSheetDefaults, getSupportRates } from "../lib/school/rates.ts";
import { sendSchoolSheets } from "../lib/school/schedule.ts";
import { decideSupport, getSupport, saveSupportSettings, saveVisitTexts } from "../lib/school/support.ts";
import type { Support } from "../lib/school/support.ts";
import { getTicketUrl } from "../lib/tickets/code.ts";
import {
  attachBuyer, createDraft, getActiveDraft, listCustomerVouchers, saveBuyer,
} from "../lib/vouchers/purchase.ts";

const url: string = process.env.TEST_DATABASE_URL ?? "";
const databaseName: string = url ? new URL(url).pathname.slice(1) : "";
// These tests erase the database, so refuse any other name
if (!databaseName.endsWith("_test")) throw new Error("TEST_DATABASE_URL must name a database ending in _test");

const NOW = new Date("2027-01-11T09:00:00Z");
const FRIDAY = "2027-01-15";
const SATURDAY = "2027-01-16";
const PARTY: Party = { babies: 0, children: 2, juniors: 0, teens: 0, adults: 2 };
const TOKEN = "a".repeat(64);
const VISITOR = "d".repeat(64);
// Wednesdays, Fridays and Saturdays, the opening days
const OPEN_DATES: string[] = ["2027-01-20", "2027-01-22", "2027-01-23", "2027-01-27", "2027-01-29", "2027-01-30"];
let pool: Pool;

const minutesLater = (minutes: number): Date => new Date(NOW.getTime() + minutes * 60_000);
const request = (changes: Partial<HoldRequest> = {}): HoldRequest => ({
  slug: "visite", date: FRIDAY, startMinute: 600, durationMinutes: 60, party: PARTY, optionIds: [], holderToken: TOKEN, visitorHash: null, ...changes,
});

/**
 * Hold a slot for a customer whose email is verified.
 *
 * Args :
 * changes (Partial<HoldRequest>): differences from the default request.
 *
 * Return :
 * The reservation and customer identifiers (Promise<{ publicId: string; userId: number }>)
 */
async function verified(changes: Partial<HoldRequest> = {}): Promise<{ publicId: string; userId: number }> {
  const token: string = changes.holderToken ?? TOKEN;
  const { publicId } = await createHold(pool, request(changes), NOW);
  const email: string = `${publicId}@example.com`;
  await saveContact(pool, publicId, token, { name: "Test", email, phone: "0791234567", comment: "" }, false, NOW);
  return { publicId, userId: await attachCustomer(pool, publicId, token, email, NOW) };
}

/**
 * Create a confirmed reservation that belongs to a new customer.
 *
 * Args :
 * changes (Partial<HoldRequest>): differences from the default request.
 *
 * Return :
 * The reservation and customer identifiers (Promise<{ publicId: string; userId: number }>)
 */
async function confirmed(changes: Partial<HoldRequest> = {}): Promise<{ publicId: string; userId: number }> {
  const result = await verified(changes);
  await lockForPayment(pool, result.publicId, changes.holderToken ?? TOKEN, NOW);
  await settlePayment(pool, result.publicId, true);
  return result;
}

/**
 * Build a week with one opening period on some days.
 *
 * Args :
 * days (Record<number, [number, number]>): start and end per ISO weekday.
 *
 * Return :
 * The periods of each day, Monday first (Interval[][])
 */
const weekOf = (days: Record<number, [number, number]>): Interval[][] =>
  Array.from({ length: 7 }, (_, index) => (days[index + 1] ? [{ start: days[index + 1][0], end: days[index + 1][1] }] : []));

before(async () => {
  const admin = await mysql.createConnection({ uri: url });
  await admin.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);
  await admin.query(`CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4`);
  await admin.end();
  const directory: string = path.join(import.meta.dirname, "../db/migrations");
  assert.equal((await migrate(url, directory)).length, 27);
  assert.deepEqual(await migrate(url, directory), []);
  pool = createPool(url);
  // Vouchers must not download the starting photos of the main site during the tests
  await pool.query("UPDATE activities SET photo_url = NULL");
});

beforeEach(async () => {
  for (const table of ["newsletters", "payments", "invoices", "invoice_counters", "reservations", "vouchers", "users", "login_codes", "blocks", "closures", "special_periods", "calendar_blocks", "session_dates", "bans", "admin_accounts", "admin_login_attempts"]) {
    await pool.query(`DELETE FROM ${table}`);
  }
  await pool.query("DELETE FROM opening_hours WHERE activity_id IS NOT NULL");
});

after(async () => pool?.end());

test("starting prices match the agreed ones", async () => {
  const price = async (id: number, minutes: number, party: Partial<Party>): Promise<number | undefined> =>
    getQuotes(await getRates(pool, id), { babies: 0, children: 0, juniors: 0, teens: 0, adults: 0, ...party })
      .find((quote) => quote.durationMinutes === minutes)?.priceCents;
  assert.equal(await price(1, 90, { children: 2, adults: 2 }), 12000);
  assert.equal(await price(1, 60, { children: 3, adults: 2 }), 10000);
  assert.equal(await price(1, 180, { children: 9, adults: 2 }), 36000);
  assert.equal(await price(1, 180, { children: 2 }), undefined);
  assert.equal(await price(1, 120, { children: 21 }), undefined);
  assert.equal(await price(3, 60, { children: 4, adults: 2 }), 8000);
  assert.equal(await price(3, 60, { children: 4, adults: 3 }), 10000);
  assert.equal(await price(3, 60, { children: 5 }), undefined);
  assert.equal(await price(8, 180, { children: 12, adults: 2 }), 33000);
  assert.equal(await price(8, 180, { children: 16, adults: 2 }), undefined);
});

test("only one of many simultaneous customers gets the slot", async () => {
  const attempts = await Promise.allSettled(
    Array.from({ length: 20 }, (_, index) =>
      createHold(pool, request({ holderToken: String(index).padStart(32, "0"), startMinute: index % 2 ? 600 : 660 }), NOW),
    ),
  );
  assert.equal(attempts.filter((attempt) => attempt.status === "fulfilled").length, 1);
  for (const attempt of attempts) {
    if (attempt.status === "rejected") assert.equal(attempt.reason.code, "slot_unavailable");
  }
});

test("a booking blocks every activity", async () => {
  await createHold(pool, request(), NOW);
  assert.deepEqual(await getAvailableStarts(pool, 4, FRIDAY, 60, NOW), [810, 900, 930, 960, 1050]);
});

test("an expired hold frees the slot and cannot be paid", async () => {
  const hold = await verified();
  await assert.rejects(lockForPayment(pool, hold.publicId, TOKEN, minutesLater(15)), { code: "hold_expired" });
  await createHold(pool, request({ holderToken: "b".repeat(64) }), minutesLater(15));
});

test("another browser cannot pay for a hold", async () => {
  const hold = await verified();
  await assert.rejects(lockForPayment(pool, hold.publicId, "b".repeat(64), NOW), { code: "hold_expired" });
});

test("a new choice replaces the previous hold", async () => {
  await createHold(pool, request(), NOW);
  await createHold(pool, request({ startMinute: 660 }), NOW);
  const [rows] = await pool.query<RowDataPacket[]>("SELECT start_minute FROM reservations WHERE status = 'hold'");
  assert.deepEqual(rows.map((row) => row.start_minute), [660]);
});

test("a pending payment keeps the slot after 15 minutes, a failed one frees it", async () => {
  const hold = await verified();
  await lockForPayment(pool, hold.publicId, TOKEN, minutesLater(14));
  const other: HoldRequest = request({ holderToken: "b".repeat(64) });
  await assert.rejects(createHold(pool, other, minutesLater(40)), { code: "slot_unavailable" });
  assert.equal(await settlePayment(pool, hold.publicId, false), true);
  assert.equal(await settlePayment(pool, hold.publicId, true), false);
  await createHold(pool, other, minutesLater(40));
});

test("bookings need 12 hours of notice", async () => {
  // 10:00 local is 09:00 UTC, so the limit is 21:00 UTC the day before
  assert.ok((await getAvailableStarts(pool, 1, FRIDAY, 60, new Date("2027-01-14T21:00:00Z"))).includes(600));
  const late = new Date("2027-01-14T21:00:01Z");
  assert.ok(!(await getAvailableStarts(pool, 1, FRIDAY, 60, late)).includes(600));
  await assert.rejects(createHold(pool, request(), late), { code: "slot_unavailable" });
});

test("blocks, closures, special hours and activity hours apply", async () => {
  await pool.query("INSERT INTO blocks (date, start_minute, end_minute) VALUES (?, 600, 720)", [FRIDAY]);
  assert.deepEqual(await getAvailableStarts(pool, 1, FRIDAY, 240, NOW), [810, 870]);
  await saveSpecialPeriod(pool, null, { dateFrom: SATURDAY, dateTo: SATURDAY, label: "", activityIds: null, week: weekOf({ 6: [540, 600] }) }, NOW);
  assert.deepEqual(await getAvailableStarts(pool, 1, SATURDAY, 60, NOW), [540]);
  await pool.query("INSERT INTO closures (date_from, date_to, label) VALUES (?, ?, 'Vacances')", [FRIDAY, SATURDAY]);
  assert.deepEqual(await getAvailableStarts(pool, 1, SATURDAY, 60, NOW), []);
  await pool.query("INSERT INTO opening_hours (activity_id, weekday, start_minute, end_minute) VALUES (4, 1, 600, 660)");
  assert.deepEqual(await getAvailableStarts(pool, 4, "2027-01-18", 60, NOW), [600]);
  assert.deepEqual(await getAvailableStarts(pool, 4, "2027-01-20", 60, NOW), []);
  assert.deepEqual(await getAvailableStarts(pool, 1, "2027-01-18", 60, NOW), []);
});

test("seasonal hours apply between their dates, a shorter period wins inside them", async () => {
  const winter = { dateFrom: "2027-01-18", dateTo: "2027-03-05", label: "Hiver", activityIds: null, week: weekOf({ 3: [570, 960] }) };
  await saveSpecialPeriod(pool, null, winter, NOW);
  const wednesday = "2027-01-20";
  assert.equal((await getAvailableStarts(pool, 1, FRIDAY, 60, NOW)).at(-1), 1050);
  assert.deepEqual([(await getAvailableStarts(pool, 1, wednesday, 60, NOW))[0], (await getAvailableStarts(pool, 1, wednesday, 60, NOW)).at(-1)], [570, 900]);
  // A day left empty is closed, and the usual hours are back after the last day
  assert.deepEqual(await getAvailableStarts(pool, 1, "2027-01-22", 60, NOW), []);
  assert.equal((await getAvailableStarts(pool, 1, "2027-03-06", 60, NOW))[0], 600);

  // Same dates, but only for the rides
  await saveSpecialPeriod(pool, null, { ...winter, activityIds: [3], week: weekOf({ 3: [570, 840] }) }, NOW);
  assert.equal((await getAvailableStarts(pool, 3, wednesday, 60, NOW)).at(-1), 780);
  assert.equal((await getAvailableStarts(pool, 1, wednesday, 60, NOW)).at(-1), 900);
  await saveSpecialPeriod(pool, null, { ...winter, dateFrom: wednesday, dateTo: wednesday, week: weekOf({ 3: [600, 660] }) }, NOW);
  assert.deepEqual(await getAvailableStarts(pool, 3, wednesday, 60, NOW), [600]);
});

test("special hours can be changed and unusable ones are refused", async () => {
  const choice = { dateFrom: "2027-01-18", dateTo: "2027-01-31", label: "", activityIds: [3, 4], week: weekOf({ 3: [570, 960] }) };
  await saveSpecialPeriod(pool, null, choice, NOW);
  const [period] = await listSpecialPeriods(pool, "2027-01-01", "2027-12-31");
  assert.deepEqual(period, { ...choice, id: period.id });
  const changed = { ...choice, label: "Vacances", activityIds: null, week: weekOf({ 5: [600, 720] }) };
  await saveSpecialPeriod(pool, period.id, changed, NOW);
  assert.deepEqual(await listSpecialPeriods(pool, "2027-01-01", "2027-12-31"), [{ ...changed, id: period.id }]);
  const refused = [
    { ...choice, dateTo: "2027-01-17" }, { ...choice, dateFrom: "2026-01-01", dateTo: "2026-01-31" }, { ...choice, dateFrom: "" },
    { ...choice, activityIds: [] }, { ...choice, week: weekOf({}) }, { ...choice, dateTo: "2027-01-19" },
  ];
  for (const item of refused) await assert.rejects(saveSpecialPeriod(pool, null, item, NOW), AdminError);
  await assert.rejects(saveSpecialPeriod(pool, period.id + 1, choice, NOW), AdminError);
  await removeEntry(pool, "special_periods", period.id);
  assert.deepEqual(await listSpecialPeriods(pool, "2027-01-01", "2027-12-31"), []);
});

test("an activity refuses the age bands the admin excluded", async () => {
  const young: Party = { ...PARTY, children: 1 };
  const older: Party = { ...PARTY, children: 0, juniors: 2 };
  const vaulting = await getActivity(pool, "voltige");
  assert.deepEqual(vaulting?.excludedAges, ["babies", "children"]);
  assert.equal(vaulting?.rates.length, (await getActivity(pool, "jeux"))?.rates.length);
  await assert.rejects(createHold(pool, request({ slug: "voltige", party: young }), NOW), { code: "invalid_request" });
  await createHold(pool, request({ slug: "voltige", party: older }), NOW);

  await saveAges(pool, 1, ["juniors"], null);
  await assert.rejects(createHold(pool, request({ party: older }), NOW), { code: "invalid_request" });
  await assert.rejects(saveAges(pool, 1, ["children", "juniors", "teens", "adults"], null), AdminError);
  await saveAges(pool, 1, [], null);
  await createHold(pool, request({ party: older }), NOW);

  // An advised age is shown, but never blocks a booking
  assert.equal((await getActivity(pool, "anniversaire"))?.advisedAge, 5);
  await saveAges(pool, 1, [], 5);
  assert.equal((await getActivity(pool, "visite"))?.advisedAge, 5);
  await createHold(pool, request({ party: young }), NOW);
  await saveAges(pool, 1, [], null);
});

test("a customer moves a reservation once, and only their own", async () => {
  const { publicId, userId } = await confirmed();
  await assert.rejects(moveByCustomer(pool, publicId, userId + 1, SATURDAY, 600, NOW), { code: "reservation_not_found" });
  await moveByCustomer(pool, publicId, userId, SATURDAY, 600, NOW);
  await assert.rejects(moveByCustomer(pool, publicId, userId, FRIDAY, 600, NOW), { code: "move_not_allowed" });
});

test("a customer moves until 4 hours before, to a slot at least 12 hours away", async () => {
  const { publicId, userId } = await confirmed();
  // The activity starts at 09:00 UTC
  const limit = new Date("2027-01-15T05:00:00Z");
  const late = new Date("2027-01-15T05:00:01Z");
  await assert.rejects(moveByCustomer(pool, publicId, userId, SATURDAY, 600, late), { code: "move_not_allowed" });
  await assert.rejects(moveByCustomer(pool, publicId, userId, FRIDAY, 810, limit), { code: "slot_unavailable" });
  await moveByCustomer(pool, publicId, userId, SATURDAY, 600, limit);
});

test("a move cannot take an occupied slot", async () => {
  await confirmed({ date: SATURDAY, holderToken: "b".repeat(64) });
  const { publicId, userId } = await confirmed();
  await assert.rejects(moveByCustomer(pool, publicId, userId, SATURDAY, 600, NOW), { code: "slot_unavailable" });
});

test("a farm cancellation frees the slot and keeps the customer's own move", async () => {
  const { publicId, userId } = await confirmed();
  await pool.query("UPDATE reservations SET status = 'to_reschedule', reschedule_until = '2028-01-15' WHERE public_id = ?", [publicId]);
  await assert.rejects(moveByCustomer(pool, publicId, userId, "2028-01-19", 600, NOW), { code: "move_not_allowed" });
  await moveByCustomer(pool, publicId, userId, SATURDAY, 600, NOW);
  await moveByCustomer(pool, publicId, userId, FRIDAY, 600, NOW);
});

test("a month lists open days only and matches the single-day result", async () => {
  await createHold(pool, request(), NOW);
  await pool.query("INSERT INTO closures (date_from, date_to, label) VALUES ('2027-01-20', '2027-01-23', 'Vacances')");
  const days = await getAvailability(pool, 1, datesOfMonth("2027-01"), 60, NOW);
  assert.deepEqual(Object.keys(days), ["2027-01-13", FRIDAY, SATURDAY, "2027-01-27", "2027-01-29", "2027-01-30"]);
  assert.deepEqual(days[FRIDAY], await getAvailableStarts(pool, 1, FRIDAY, 60, NOW));
});

/**
 * List the birthday choices, in the order of the page.
 *
 * Return :
 * Ponies, small visit, complete visit, alpacas, wool, tools, balloons (Promise<number[]>)
 */
async function birthdayIds(): Promise<number[]> {
  return (await getActivity(pool, "anniversaire"))!.options.map((option) => option.id);
}

test("the birthday formulas offer the agreed programmes", async () => {
  const activity = (await getActivity(pool, "anniversaire"))!;
  const ids: number[] = await birthdayIds();
  // Positions are easier to read than identifiers
  const listed = (minutes: number): string[] =>
    listProgrammes(activity.formulas.find((formula) => formula.durationMinutes === minutes)!)
      .map((programme) => programme.map((id) => ids.indexOf(id) + 1).sort().join("")).sort();
  assert.deepEqual(listed(120), ["12", "17", "27", "3", "4", "5", "6"]);
  assert.deepEqual(listed(180), ["12", "17", "24", "27", "47", "56", "57", "67"]);
  // The complete visit goes with one choice, the others go by three
  const longest: string[] = listed(240);
  assert.equal(longest.length, 25);
  assert.deepEqual(longest.filter((programme) => programme.includes("3")), ["13", "34", "35", "36", "37"]);
  assert.ok(!activity.options.some((option) => option.label === "Traite des vaches"));
  assert.deepEqual([...new Set(activity.rates.filter((rate) => rate.isDefault).map((rate) => rate.durationMinutes))], [180]);
  assert.deepEqual(activity.formulas.map((formula) => formula.offersGift), [false, false, true]);
  assert.match(activity.formulas[0].info ?? "", /^Sans goûter/);
});

test("the complete visit goes with one choice, and only 4 hours give the honey", async () => {
  const [ponies, animals, complete, alpacas] = await birthdayIds();
  const birthday = (durationMinutes: number, optionIds: number[]): HoldRequest =>
    request({ slug: "anniversaire", startMinute: 810, durationMinutes, optionIds });
  for (const refused of [[complete], [complete, animals], [complete, ponies, alpacas], [ponies, animals]]) {
    await assert.rejects(createHold(pool, birthday(240, refused), NOW), { code: "invalid_request" });
  }
  await assert.rejects(createHold(pool, birthday(180, [complete, ponies]), NOW), { code: "invalid_request" });

  // In 2 hours, it leaves no time for anything else
  await assert.rejects(createHold(pool, birthday(120, [complete, ponies]), NOW), { code: "invalid_request" });
  await createHold(pool, birthday(120, [complete]), NOW);

  const long = await confirmed(birthday(240, [complete, ponies]));
  assert.equal((await getReservation(pool, long.publicId))?.gift, "honey");
  const short = await confirmed({ ...birthday(180, [animals, ponies]), date: SATURDAY });
  assert.equal((await getReservation(pool, short.publicId))?.gift, null);
});

test("a choice of the evening ends when the farm closes", async () => {
  const [ponies, animals, , alpacas, , , balloons] = await birthdayIds();
  const saved: Formula[] = (await getEditableActivity(pool, 8))!.formulas;
  await saveProgrammes(pool, 8, saved, [balloons]);
  const party4h = (changes: Partial<HoldRequest>): HoldRequest => request({
    slug: "anniversaire", startMinute: 870, durationMinutes: 240, optionIds: [animals, alpacas, balloons], ...changes,
  });
  await assert.rejects(createHold(pool, party4h({ startMinute: 810 }), NOW), { code: "slot_unavailable" });
  // Without the choice of the evening, the earlier slot stays possible
  await createHold(pool, party4h({ startMinute: 810, optionIds: [ponies, animals, alpacas] }), NOW);

  const { publicId, userId } = await confirmed(party4h({}));
  const reservation = await getReservation(pool, publicId);
  assert.equal(reservation?.endsAtClosing, true);
  await assert.rejects(moveByCustomer(pool, publicId, userId, SATURDAY, 810, NOW), { code: "slot_unavailable" });
  await moveByCustomer(pool, publicId, userId, SATURDAY, 870, NOW);

  // The closing time of a special period counts, but not when it is too early for an evening
  const starts = (date: string): Promise<number[]> => getAvailableStarts(pool, 8, date, 240, NOW, 0, 1, true);
  const period = { dateFrom: "2027-01-20", dateTo: "2027-01-20", label: "", activityIds: null };
  await saveSpecialPeriod(pool, null, { ...period, week: weekOf({ 3: [600, 1140] }) }, NOW);
  assert.deepEqual(await starts("2027-01-20"), [900]);
  await pool.query("DELETE FROM special_periods");
  await saveSpecialPeriod(pool, null, { ...period, week: weekOf({ 3: [600, 960] }) }, NOW);
  assert.deepEqual(await starts("2027-01-20"), []);
  await saveProgrammes(pool, 8, saved, []);
});

test("the farm changes the programmes of a duration", async () => {
  const saved = (await getEditableActivity(pool, 8))!;
  const [ponies, animals, , alpacas, , , balloons] = await birthdayIds();
  const change = (changes: Partial<Formula>): Formula[] => [{ ...saved.formulas[0], ...changes }, ...saved.formulas.slice(1)];
  // A choice without partner, no complete programme, a grid without number, then an unknown choice
  await assert.rejects(saveProgrammes(pool, 8, change({ requiredOptions: 3, pairs: [[ponies, animals], [alpacas, alpacas]] }), []), AdminError);
  await assert.rejects(saveProgrammes(pool, 8, change({ pairs: [] }), []), AdminError);
  await assert.rejects(saveProgrammes(pool, 8, change({ requiredOptions: null }), []), AdminError);
  await assert.rejects(saveProgrammes(pool, 8, change({ pairs: [[1, 1]] }), []), AdminError);

  await saveProgrammes(pool, 8, change({ pairs: [[alpacas, ponies]], info: "Test" }), [balloons]);
  const changed = (await getActivity(pool, "anniversaire"))!;
  assert.deepEqual(changed.formulas[0].pairs, [[ponies, alpacas]]);
  assert.equal(changed.formulas[0].info, "Test");
  await saveProgrammes(pool, 8, saved.formulas, []);
  assert.deepEqual((await getEditableActivity(pool, 8))?.formulas, saved.formulas);
});

test("the farm changes the texts and the gallery of the invitations", async () => {
  const texts: InvitationTexts = await getInvitationTexts(pool);
  assert.equal(texts.card_title, "Invitation à mon anniversaire");
  assert.equal(texts.back_activities.split("\n").length, 3);
  await assert.rejects(saveInvitationTexts(pool, { ...texts, card_birthday: "Bon anniversaire {prénom}" }), { name: "AdminError", message: /\{âge\}/ });
  await assert.rejects(saveInvitationTexts(pool, { ...texts, back_activities: "a\nb\nc\nd" }), AdminError);
  await saveInvitationTexts(pool, { ...texts, card_title: "Fête à la ferme", back_activities: "a\n\n b " });
  const changed: InvitationTexts = await getInvitationTexts(pool);
  assert.deepEqual([changed.card_title, changed.back_activities], ["Fête à la ferme", "a\nb"]);
  await saveInvitationTexts(pool, texts);

  const [ponies, animals, , alpacas] = await birthdayIds();
  assert.deepEqual((await listLinkableOptions(pool)).map((option) => option.id), await birthdayIds());
  const add = (alt: string, position: number, optionIds: number[]): Promise<number> =>
    addGalleryPhoto(pool, Buffer.from(alt), { alt, position, optionIds });
  const hall: number = await add("Salle", 1, []);
  const alpaca: number = await add("Alpaga", 2, [alpacas]);
  const pony: number = await add("Poney", 3, [ponies]);
  // A choice of another activity cannot be linked, and leaves nothing behind
  await assert.rejects(add("Autre", 4, [999]), AdminError);
  assert.equal((await listGallery(pool)).length, 3);

  // The photos of the programme come first
  const { publicId } = await confirmed({ slug: "anniversaire", startMinute: 810, durationMinutes: 180, optionIds: [ponies, animals] });
  const { id } = (await getReservation(pool, publicId))!;
  const listed = async (): Promise<number[]> => (await listInvitationPhotos(pool, id)).map((photo) => photo.id);
  assert.deepEqual(await listed(), [pony, hall, alpaca]);
  await updateGalleryPhoto(pool, alpaca, { alt: "Alpaga blanc", position: 0, optionIds: [animals] });
  assert.deepEqual(await listed(), [alpaca, pony, hall]);

  // The image goes with its entry, and two photos always stay
  await removeGalleryPhoto(pool, hall);
  const [photos] = await pool.query<RowDataPacket[]>("SELECT id FROM photos WHERE data = 'Salle'");
  assert.equal(photos.length, 0);
  await assert.rejects(removeGalleryPhoto(pool, pony), AdminError);
  await assert.rejects(removeGalleryPhoto(pool, hall), AdminError);
});

test("the emails of a birthday open its invitations", async () => {
  process.env.APP_URL ??= "http://localhost:3000";
  const [ponies, animals] = await birthdayIds();
  const birthday = await confirmed({ slug: "anniversaire", startMinute: 810, durationMinutes: 180, optionIds: [ponies, animals] });
  const visit = await confirmed({ date: SATURDAY, startMinute: 810 });
  const write = async (publicId: string, isChange: boolean, now: Date = NOW): Promise<Mail> => {
    const reservation = (await getReservation(pool, publicId))!;
    return attachInvitation(pool, buildChangeMail(reservation, { kind: "moved", isByCustomer: true }), reservation, isChange, now);
  };
  const address: string = `/reservation/${birthday.publicId}/invitations`;
  const first: Mail = await write(birthday.publicId, false);
  assert.ok(first.html.includes(address) && first.text.includes(address));
  assert.doesNotMatch(first.text, /ancienne date/);
  assert.match((await write(birthday.publicId, true)).text, /ancienne date/);
  assert.doesNotMatch((await write(visit.publicId, true)).text, /invitations/);
  // Once the party has started, nobody needs invitations
  assert.doesNotMatch((await write(birthday.publicId, true, new Date("2027-01-15T13:00:00Z"))).text, /invitations/);
});

test("a birthday needs a programme that belongs to it", async () => {
  const birthday = (optionIds: number[]): HoldRequest =>
    request({ slug: "anniversaire", startMinute: 810, durationMinutes: 180, optionIds });
  const [ponies, animals, , alpacas] = await birthdayIds();
  await assert.rejects(createHold(pool, birthday([]), NOW), { code: "invalid_request" });
  await assert.rejects(createHold(pool, birthday([999]), NOW), { code: "invalid_request" });
  await assert.rejects(createHold(pool, request({ optionIds: [1] }), NOW), { code: "invalid_request" });
  await assert.rejects(createHold(pool, birthday([animals]), NOW), { code: "invalid_request" });
  await assert.rejects(createHold(pool, birthday([ponies, alpacas]), NOW), { code: "invalid_request" });
  // The previous choices are hidden
  await assert.rejects(createHold(pool, birthday([1, 3]), NOW), { code: "invalid_request" });
  await createHold(pool, birthday([alpacas, animals, alpacas]), NOW);
  const hold = await getActiveHold(pool, TOKEN, NOW);
  assert.deepEqual(hold?.options, ["Petite visite des animaux (1 h)", "Balade avec les alpagas"]);
  assert.equal(hold?.expiresAt?.getTime(), minutesLater(15).getTime());
});

test("a hold is visible to its browser until it is released or expires", async () => {
  await createHold(pool, request(), NOW);
  assert.equal((await getActiveHold(pool, TOKEN, NOW))?.slug, "visite");
  assert.equal(await getActiveHold(pool, "b".repeat(64), NOW), null);
  assert.equal(await getActiveHold(pool, TOKEN, minutesLater(15)), null);
  await releaseHold(pool, TOKEN);
  assert.equal(await getActiveHold(pool, TOKEN, NOW), null);
});

const EMAIL = "marie@example.com";
const CONTACT = { name: "Marie", email: EMAIL, phone: "0791234567", comment: "" };

/**
 * Request a code and catch it instead of sending an email.
 *
 * Args :
 * now (Date): instant of the request.
 *
 * Return :
 * The answer and the code (Promise<{ result: string; code: string }>)
 */
async function requestCode(now: Date): Promise<{ result: string; code: string }> {
  let code: string = "";
  const result: string = await requestLoginCode(pool, EMAIL, null, async (value) => { code = value; }, now);
  return { result, code };
}

test("a code works once, before it expires", async () => {
  const { code } = await requestCode(NOW);
  assert.equal(await verifyLoginCode(pool, "other@example.com", code, NOW), false);
  assert.equal(await verifyLoginCode(pool, EMAIL, code, minutesLater(10)), false);
  assert.equal(await verifyLoginCode(pool, EMAIL, code, minutesLater(9)), true);
  assert.equal(await verifyLoginCode(pool, EMAIL, code, minutesLater(9)), false);
});

test("a code stops working after 5 wrong attempts, even in parallel", async () => {
  const { code } = await requestCode(NOW);
  const wrong: string = code === "000000" ? "000001" : "000000";
  await Promise.all(Array.from({ length: 5 }, () => verifyLoginCode(pool, EMAIL, wrong, NOW)));
  assert.equal(await verifyLoginCode(pool, EMAIL, code, NOW), false);
});

test("codes are limited to one per minute and five per hour", async () => {
  const results = await Promise.all(Array.from({ length: 5 }, () => requestCode(NOW)));
  assert.deepEqual(results.map((item) => item.result).sort(), ["sent", "too_soon", "too_soon", "too_soon", "too_soon"]);
  const first: string = results.find((item) => item.result === "sent")?.code ?? "";
  for (const minutes of [2, 4, 6, 8]) assert.equal((await requestCode(minutesLater(minutes))).result, "sent");
  assert.equal(await verifyLoginCode(pool, EMAIL, first, minutesLater(8)), false);
  assert.equal((await requestCode(minutesLater(10))).result, "too_many");
  assert.equal((await requestCode(minutesLater(61))).result, "sent");
});

test("one visitor gets 10 codes per hour, whatever the addresses", async () => {
  const ask = (index: number, visitor: string, now: Date): Promise<string> =>
    requestLoginCode(pool, `person${index}@example.com`, visitor, async () => {}, now);
  const results: string[] = await Promise.all(Array.from({ length: 12 }, (_, index) => ask(index, VISITOR, NOW)));
  assert.equal(results.filter((result) => result === "sent").length, 10);
  assert.equal(results.filter((result) => result === "visitor_limit").length, 2);
  assert.equal(await ask(20, "e".repeat(64), NOW), "sent");
  assert.equal(await ask(21, VISITOR, minutesLater(61)), "sent");
});

test("one visitor holds 3 slots at once, even with several browsers in parallel", async () => {
  const hold = (index: number, now: Date, visitorHash: string = VISITOR) =>
    createHold(pool, request({ date: OPEN_DATES[index], holderToken: String(index).padStart(64, "0"), visitorHash }), now);
  const attempts = await Promise.allSettled([0, 1, 2].map((index) => hold(index, NOW)));
  assert.deepEqual(attempts.map((attempt) => attempt.status), ["fulfilled", "fulfilled", "fulfilled"]);
  await assert.rejects(hold(3, NOW), { code: "too_many_holds" });
  // Changing the slot of a browser replaces its hold
  await hold(1, minutesLater(1));
  await hold(4, NOW, "e".repeat(64));
  await hold(5, minutesLater(16));
});

test("parallel holds on different dates cannot exceed the limit", async () => {
  const attempts = await Promise.allSettled(OPEN_DATES.map((date, index) =>
    createHold(pool, request({ date, holderToken: String(index).padStart(64, "0"), visitorHash: VISITOR }), NOW)));
  assert.equal(attempts.filter((attempt) => attempt.status === "fulfilled").length, 3);
  for (const attempt of attempts) if (attempt.status === "rejected") assert.equal(attempt.reason.code, "too_many_holds");
});

test("one visitor holds 10 slots per hour, and their hash is erased after a day", async () => {
  const hold = (now: Date) => createHold(pool, request({ visitorHash: VISITOR }), now);
  for (let index = 0; index < 10; index += 1) await hold(NOW);
  await assert.rejects(hold(NOW), { code: "too_many_holds" });
  // The refused choice leaves the previous hold in place
  assert.ok(await getActiveHold(pool, TOKEN, NOW));
  await hold(minutesLater(61));
  await forgetVisitors(pool, minutesLater(24 * 60 + 30));
  const [rows] = await pool.query<RowDataPacket[]>("SELECT COUNT(visitor_hash) AS kept, COUNT(*) AS total FROM reservations");
  assert.deepEqual([rows[0].kept, rows[0].total], [1, 11]);
});

test("a failed delivery does not count as a sent code", async () => {
  await assert.rejects(requestLoginCode(pool, EMAIL, null, async () => { throw new Error("SMTP down"); }, NOW), /SMTP down/);
  assert.equal((await requestCode(NOW)).result, "sent");
});

test("a reservation needs a verified email before payment", async () => {
  const { publicId } = await createHold(pool, request(), NOW);
  await saveContact(pool, publicId, TOKEN, CONTACT, true, NOW);
  await assert.rejects(lockForPayment(pool, publicId, TOKEN, NOW), { code: "hold_expired" });
  await assert.rejects(attachCustomer(pool, publicId, TOKEN, "other@example.com", NOW), { code: "hold_expired" });
  await assert.rejects(attachCustomer(pool, publicId, "b".repeat(64), EMAIL, NOW), { code: "hold_expired" });
  await attachCustomer(pool, publicId, TOKEN, EMAIL, NOW);
  assert.equal(typeof (await getActiveHold(pool, TOKEN, NOW))?.userId, "number");
  // New details must be verified again
  await saveContact(pool, publicId, TOKEN, { ...CONTACT, email: "new@example.com" }, false, NOW);
  assert.equal((await getActiveHold(pool, TOKEN, NOW))?.userId, null);
  await assert.rejects(saveContact(pool, publicId, TOKEN, CONTACT, false, minutesLater(15)), { code: "hold_expired" });
});

test("a returning customer keeps one account and their newsletter choice", async () => {
  const ids: number[] = [];
  for (const wantsNewsletter of [true, false]) {
    const { publicId } = await createHold(pool, request(), NOW);
    await saveContact(pool, publicId, TOKEN, CONTACT, wantsNewsletter, NOW);
    ids.push(await attachCustomer(pool, publicId, TOKEN, EMAIL, NOW));
  }
  assert.equal(ids[0], ids[1]);
  const [users] = await pool.query<RowDataPacket[]>("SELECT newsletter_opt_in_at FROM users");
  assert.equal(users.length, 1);
  assert.notEqual(users[0].newsletter_opt_in_at, null);
});

test("a session belongs to one customer until it is closed or expires", async () => {
  const { userId } = await verified();
  const token: string = await createCustomerSession(pool, userId, NOW);
  assert.equal((await getSessionCustomer(pool, token, NOW))?.id, userId);
  assert.equal(await getSessionCustomer(pool, "b".repeat(64), NOW), null);
  assert.equal(await getSessionCustomer(pool, token, minutesLater(30 * 24 * 60)), null);
  await deleteSession(pool, token);
  assert.equal(await getSessionCustomer(pool, token, NOW), null);
});

const PAYMENT_ID = "tr_test";

/**
 * Create a payment service that answers with a chosen status.
 *
 * Args :
 * status (string): status of every payment read.
 *
 * Return :
 * The payment service (PaymentProvider)
 */
function providerWith(status: string): PaymentProvider {
  const payment = { id: PAYMENT_ID, isTest: true, refundedCents: 0, checkoutUrl: "https://pay.example.com" };
  return { create: async () => ({ ...payment, status: "open" }), get: async () => ({ ...payment, status }), refund: async () => {} };
}

/**
 * Start a payment for a verified customer.
 *
 * Return :
 * The public identifier of the reservation (Promise<string>)
 */
async function paying(): Promise<string> {
  const { publicId } = await verified();
  await startPayment(pool, providerWith("open"), publicId, TOKEN, NOW);
  return publicId;
}

test("a paid payment confirms once and sends each email once, even in parallel", async () => {
  process.env.MAIL_FROM = "farm@example.com";
  const publicId: string = await paying();
  const mails: Mail[] = [];
  const send = async (mail: Mail): Promise<void> => { mails.push(mail); };
  await Promise.all(Array.from({ length: 5 }, () => syncPayment(pool, providerWith("paid"), PAYMENT_ID, send)));
  assert.equal((await getReservation(pool, publicId))?.status, "confirmed");
  assert.deepEqual(mails.map((mail) => mail.to).sort(), [`${publicId}@example.com`, "farm@example.com"].sort());
  assert.match(String(mails.find((mail) => mail.attachments)?.attachments?.[0].content), /DTSTART:20270115T090000Z/);
});

test("the confirmation of a birthday offers its invitations, not the one of a visit", async () => {
  process.env.APP_URL ??= "http://localhost:3000";
  const [ponies, animals] = await birthdayIds();
  const confirm = async (changes: Partial<HoldRequest>): Promise<string> => {
    const { publicId } = await verified(changes);
    await startPayment(pool, providerWith("open"), publicId, changes.holderToken ?? TOKEN, NOW);
    // The emails use the real clock, so the party moves far enough
    await pool.query("UPDATE reservations SET date = '2099-01-16' WHERE public_id = ?", [publicId]);
    const mails: Mail[] = [];
    await syncPayment(pool, providerWith("paid"), PAYMENT_ID, async (mail) => { mails.push(mail); });
    await pool.query("DELETE FROM payments");
    return mails.find((mail) => mail.to === `${publicId}@example.com`)!.text;
  };
  const birthday = { slug: "anniversaire", startMinute: 810, durationMinutes: 180, optionIds: [ponies, animals] };
  assert.match(await confirm(birthday), /\/invitations/);
  assert.doesNotMatch(await confirm({ date: SATURDAY, startMinute: 810 }), /\/invitations/);
});

test("open and pending payments keep the slot, final failures free it", async () => {
  const publicId: string = await paying();
  const send = async (): Promise<void> => assert.fail("no email expected");
  for (const status of ["open", "pending"]) {
    await syncPayment(pool, providerWith(status), PAYMENT_ID, send);
    assert.equal((await getReservation(pool, publicId))?.status, "awaiting_payment");
  }
  await syncPayment(pool, providerWith("expired"), PAYMENT_ID, send);
  assert.equal((await getReservation(pool, publicId))?.status, "released");
  await syncPayment(pool, providerWith("paid"), "tr_unknown", send);
});

test("a failed email is sent by the next attempt, without repeating the other", async () => {
  process.env.MAIL_FROM = "farm@example.com";
  const publicId: string = await paying();
  const sent: string[] = [];
  const send = (isDown: boolean) => async (mail: Mail): Promise<void> => {
    if (isDown && mail.to !== "farm@example.com") throw new Error("SMTP down");
    sent.push(mail.to);
  };
  await assert.rejects(syncPayment(pool, providerWith("paid"), PAYMENT_ID, send(true)), /SMTP down/);
  assert.equal((await getReservation(pool, publicId))?.status, "confirmed");
  assert.deepEqual(await processPendingPayments(pool, providerWith("paid"), send(false), NOW), { checked: 1, failed: 0, freed: 0 });
  assert.deepEqual(sent, ["farm@example.com", `${publicId}@example.com`]);
  assert.equal((await processPendingPayments(pool, providerWith("paid"), send(false), NOW)).checked, 0);
});

test("a payment that cannot be created gives the hold back without extra time", async () => {
  const { publicId } = await verified();
  const broken: PaymentProvider = { ...providerWith("open"), create: async () => { throw new Error("Mollie down"); } };
  await assert.rejects(startPayment(pool, broken, publicId, TOKEN, NOW), /Mollie down/);
  assert.equal((await getActiveHold(pool, TOKEN, minutesLater(14)))?.publicId, publicId);
  assert.equal(await getActiveHold(pool, TOKEN, minutesLater(15)), null);
});

test("the recurring task recovers lost webhooks and interrupted payments", async () => {
  delete process.env.MAIL_FROM;
  const lost: string = await paying();
  assert.equal((await processPendingPayments(pool, providerWith("paid"), async () => {}, NOW)).checked, 1);
  assert.equal((await getReservation(pool, lost))?.status, "confirmed");
  const { publicId } = await verified({ startMinute: 810, holderToken: "b".repeat(64) });
  await lockForPayment(pool, publicId, "b".repeat(64), NOW);
  assert.equal((await processPendingPayments(pool, providerWith("open"), async () => {}, minutesLater(14))).freed, 0);
  assert.equal((await processPendingPayments(pool, providerWith("open"), async () => {}, minutesLater(15))).freed, 1);
});

test("expired sessions and old codes are deleted, valid ones stay", async () => {
  const { userId } = await verified();
  const token: string = await createCustomerSession(pool, userId, NOW);
  await requestLoginCode(pool, "old@example.com", null, async () => {}, NOW);
  const early = await deleteExpiredData(pool, minutesLater(60));
  assert.deepEqual([early.sessions, early.codes], [0, 0]);
  assert.ok(await getSessionCustomer(pool, token, minutesLater(60)));
  const late = await deleteExpiredData(pool, minutesLater(30 * 24 * 60));
  assert.deepEqual([late.sessions, late.codes], [1, 1]);
});

test("unpaid reservations are deleted after 30 days, never those that received money", async () => {
  const month: number = 30 * 24 * 60;
  const failed: string = await paying();
  await syncPayment(pool, providerWith("expired"), PAYMENT_ID, async () => {});
  const abandoned = await createHold(pool, request(), NOW);
  const { publicId: kept } = await confirmed({ startMinute: 810, holderToken: "b".repeat(64) });
  assert.equal((await deleteExpiredData(pool, minutesLater(month))).reservations, 0);
  assert.equal((await deleteExpiredData(pool, minutesLater(month + 1))).reservations, 2);
  assert.equal(await getReservation(pool, failed), null);
  assert.equal(await getReservation(pool, abandoned.publicId), null);
  assert.equal((await getReservation(pool, kept))?.status, "confirmed");
});

test("a released reservation whose money arrived late is kept", async () => {
  delete process.env.MAIL_FROM;
  const publicId: string = await paying();
  await syncPayment(pool, providerWith("expired"), PAYMENT_ID, async () => {});
  await syncPayment(pool, providerWith("paid"), PAYMENT_ID, async () => {});
  assert.equal((await deleteExpiredData(pool, minutesLater(60 * 24 * 60))).reservations, 0);
  assert.equal((await getReservation(pool, publicId))?.status, "released");
});

test("money received for a freed slot is reported to the farm once", async () => {
  process.env.MAIL_FROM = "farm@example.com";
  const publicId: string = await paying();
  await syncPayment(pool, providerWith("expired"), PAYMENT_ID, async () => {});
  const subjects: string[] = [];
  const send = async (mail: Mail): Promise<void> => { subjects.push(mail.subject); };
  await syncPayment(pool, providerWith("paid"), PAYMENT_ID, send);
  await syncPayment(pool, providerWith("paid"), PAYMENT_ID, send);
  assert.deepEqual(subjects, ["À traiter : paiement reçu sans réservation"]);
  assert.equal((await getReservation(pool, publicId))?.status, "released");
});

const MANUAL: ManualBooking = {
  activityId: 1, date: FRIDAY, startMinute: 600, durationMinutes: 60, party: PARTY, priceCents: null, isPaid: false,
  allowClose: false, contact: { name: "Paul", email: "", phone: "0791234567", comment: "" },
};

test("a reminder leaves once, 48 hours before the activity", async () => {
  // Friday 10:00 at the farm is 96 hours after NOW
  const { publicId } = await confirmed();
  const mails: Mail[] = [];
  const send = async (mail: Mail): Promise<void> => { mails.push(mail); };
  assert.deepEqual(await sendReminders(pool, send, minutesLater(48 * 60 - 1)), { sent: 0, failed: 0 });
  const refuse = async (): Promise<void> => { throw new Error("server down"); };
  assert.deepEqual(await sendReminders(pool, refuse, minutesLater(48 * 60)), { sent: 0, failed: 1 });
  assert.deepEqual(await sendReminders(pool, send, minutesLater(48 * 60)), { sent: 1, failed: 0 });
  assert.deepEqual(await sendReminders(pool, send, minutesLater(49 * 60)), { sent: 0, failed: 0 });
  assert.equal(mails[0].to, `${publicId}@example.com`);
  assert.match(mails[0].text, /encore déplacer/);
});

test("late bookings, late moves, cancelled and past activities get no reminder", async () => {
  const later: Date = minutesLater(60 * 60);
  const count = async (now: Date): Promise<number> => (await sendReminders(pool, async () => {}, now)).sent;
  const contact = { ...MANUAL.contact, email: "paul@example.com" };
  const late: string = await createByAdmin(pool, { ...MANUAL, contact }, later);
  assert.equal(await count(later), 0);
  await cancelReservation(pool, late);

  const { publicId } = await confirmed();
  assert.equal(await count(minutesLater(97 * 60)), 0);
  await moveByAdmin(pool, publicId, FRIDAY, 840, false, later);
  assert.equal(await count(later), 0);
  // A move to a distant date gets its own reminder
  await moveByAdmin(pool, publicId, "2027-01-22", 600, false, later);
  assert.equal(await count(minutesLater((7 * 24 + 60) * 60)), 1);

  const cancelled = await confirmed({ holderToken: "b".repeat(64) });
  await cancelReservation(pool, cancelled.publicId);
  assert.equal(await count(later), 0);
});

test("the reminder of an unpaid booking asks to pay at the farm", async () => {
  await createByAdmin(pool, { ...MANUAL, contact: { ...MANUAL.contact, email: "paul@example.com" } }, NOW);
  const texts: string[] = [];
  await sendReminders(pool, async (mail) => { texts.push(mail.text); }, minutesLater(50 * 60));
  assert.match(texts[0], /À payer sur place/);
});

const code = (expected: string) => (error: { code?: string }): boolean => error.code === expected;

const MAIN_EMAIL = "main@example.com";
const HELPER_EMAIL = "helper@example.com";
const PASSWORD = "correct horse battery";
const refused = (message: RegExp) => (error: unknown): boolean => error instanceof AdminError && message.test(error.message);

/**
 * Check a password without a known visitor.
 *
 * Args :
 * email (string): address of the account.
 * password (string): typed password.
 * now (Date): instant of the attempt.
 *
 * Return :
 * "right", or the reason of the refusal (Promise<string>)
 */
async function tryPassword(email: string, password: string, now: Date = NOW): Promise<string> {
  const result = await checkAdminCredentials(pool, { email, password }, null, now);
  return "error" in result ? result.error : "right";
}

/**
 * Request a code for the panel and catch it.
 *
 * Args :
 * email (string): address of the account.
 * now (Date): instant of the request.
 *
 * Return :
 * The code (Promise<string>)
 */
async function adminCode(email: string, now: Date = NOW): Promise<string> {
  let code: string = "";
  assert.equal(await requestLoginCode(pool, email, null, async (value) => { code = value; }, now, "admin"), "sent");
  return code;
}

/**
 * Sign an admin in with both steps.
 *
 * Args :
 * email (string): address of the account.
 * password (string): password of the account.
 * now (Date): instant of the login.
 * isRemembered (boolean): true for a session of 7 days.
 *
 * Return :
 * The session token (Promise<string>)
 */
async function signIn(email: string, password: string = PASSWORD, now: Date = NOW, isRemembered: boolean = false): Promise<string> {
  const result = await openAdminSession(pool, { email, password, code: await adminCode(email, now) }, isRemembered, null, now);
  assert.ok("token" in result);
  return result.token;
}

test("the panel opens with the address, the password and a code that works once", async () => {
  delete process.env.ADMIN_EMAIL;
  assert.equal(await tryPassword(MAIN_EMAIL, PASSWORD), "not_configured");
  await assert.rejects(setMainAdminPassword(pool, PASSWORD), /ADMIN_EMAIL/);
  process.env.ADMIN_EMAIL = " Main@Example.com ";
  await assert.rejects(setMainAdminPassword(pool, "too short"));
  await setMainAdminPassword(pool, PASSWORD);

  assert.equal(await tryPassword(MAIN_EMAIL, "wrong"), "wrong_credentials");
  assert.equal(await tryPassword("unknown@example.com", PASSWORD), "wrong_credentials");
  assert.equal(await tryPassword("MAIN@example.com", PASSWORD), "right");

  const code: string = await adminCode(MAIN_EMAIL);
  const open = (changes: object, now: Date = NOW) =>
    openAdminSession(pool, { email: MAIN_EMAIL, password: PASSWORD, code, ...changes }, false, null, now);
  assert.deepEqual(await open({ password: "wrong" }), { error: "wrong_credentials" });
  assert.deepEqual(await open({ code: code === "000000" ? "000001" : "000000" }), { error: "wrong_code" });
  assert.deepEqual(await open({}, minutesLater(10)), { error: "wrong_code" });
  assert.ok("token" in (await open({})));
  assert.deepEqual(await open({}), { error: "wrong_code" });
});

test("customer codes and admin codes never replace each other", async () => {
  const forCustomer: string = (await requestCode(NOW)).code;
  const forAdmin: string = await adminCode(EMAIL);
  if (forCustomer !== forAdmin) {
    assert.equal(await verifyLoginCode(pool, EMAIL, forCustomer, NOW, "admin"), false);
    assert.equal(await verifyLoginCode(pool, EMAIL, forAdmin, NOW), false);
  }
  assert.equal(await verifyLoginCode(pool, EMAIL, forCustomer, NOW), true);
  assert.equal(await verifyLoginCode(pool, EMAIL, forAdmin, NOW, "admin"), true);
});

test("an admin session lasts 12 hours, or 7 days when remembered", async () => {
  process.env.ADMIN_EMAIL = MAIN_EMAIL;
  await setMainAdminPassword(pool, PASSWORD);
  const short: string = await signIn(MAIN_EMAIL);
  const long: string = await signIn(MAIN_EMAIL, PASSWORD, minutesLater(2), true);
  assert.deepEqual([(await getSessionAdmin(pool, short, minutesLater(719)))?.email, await getSessionAdmin(pool, short, minutesLater(720))], [MAIN_EMAIL, null]);
  assert.ok(await getSessionAdmin(pool, long, minutesLater(7 * 1440)));
  assert.equal(await getSessionAdmin(pool, long, minutesLater(7 * 1440 + 2)), null);
});

test("10 wrong passwords block one address only, known or not", async () => {
  process.env.ADMIN_EMAIL = MAIN_EMAIL;
  await setMainAdminPassword(pool, PASSWORD);
  await createAdminAccount(pool, HELPER_EMAIL, PASSWORD, NOW);
  for (const email of [MAIN_EMAIL, "unknown@example.com"]) {
    // Parallel guesses share the same limit
    const guesses: string[] = await Promise.all(Array.from({ length: 12 }, () => tryPassword(email, "wrong")));
    assert.equal(guesses.filter((guess) => guess === "wrong_credentials").length, 10);
    assert.equal(guesses.filter((guess) => guess === "locked").length, 2);
  }
  assert.equal(await tryPassword(HELPER_EMAIL, PASSWORD), "right");
  // A refused attempt does not make the wait longer
  assert.equal(await tryPassword(MAIN_EMAIL, PASSWORD, minutesLater(14)), "locked");
  assert.equal(await tryPassword(MAIN_EMAIL, PASSWORD, minutesLater(15)), "right");
  // The server's command removes the block
  await Promise.all(Array.from({ length: 10 }, () => tryPassword(MAIN_EMAIL, "wrong", minutesLater(20))));
  await setMainAdminPassword(pool, PASSWORD);
  assert.equal(await tryPassword(MAIN_EMAIL, PASSWORD, minutesLater(20)), "right");
});

test("one visitor gets 20 wrong passwords per hour, whatever the addresses", async () => {
  process.env.ADMIN_EMAIL = MAIN_EMAIL;
  const guess = async (index: number, visitor: string, now: Date): Promise<string> => {
    const result = await checkAdminCredentials(pool, { email: `person${index}@example.com`, password: "wrong" }, visitor, now);
    return "error" in result ? result.error : "right";
  };
  const guesses: string[] = await Promise.all(Array.from({ length: 22 }, (_, index) => guess(index, VISITOR, NOW)));
  assert.equal(guesses.filter((result) => result === "visitor_limit").length, 2);
  assert.equal(await guess(30, "e".repeat(64), NOW), "wrong_credentials");
  assert.equal(await guess(31, VISITOR, minutesLater(60)), "wrong_credentials");
  await deleteExpiredData(pool, minutesLater(24 * 60 + 1));
  const [rows] = await pool.query<RowDataPacket[]>("SELECT COUNT(*) AS total FROM admin_login_attempts");
  assert.equal(rows[0].total, 1);
});

test("a temporary password must be replaced, which closes the other sessions", async () => {
  process.env.ADMIN_EMAIL = MAIN_EMAIL;
  const id: number = await createAdminAccount(pool, " Helper@Example.com ", PASSWORD, NOW);
  await assert.rejects(createAdminAccount(pool, HELPER_EMAIL, PASSWORD, NOW), refused(/déjà un compte/));
  await assert.rejects(createAdminAccount(pool, MAIN_EMAIL, PASSWORD, NOW), refused(/compte principal/));
  await assert.rejects(createAdminAccount(pool, "not an address", PASSWORD, NOW), refused(/adresse/));
  await assert.rejects(createAdminAccount(pool, "short@example.com", "too short", NOW), refused(/12/));

  const kept: string = await signIn(HELPER_EMAIL);
  const other: string = await signIn(HELPER_EMAIL, PASSWORD, minutesLater(2));
  const account = await getSessionAdmin(pool, kept, NOW);
  assert.deepEqual([account?.isMain, account?.mustChangePassword], [false, true]);
  const next: string = "another long password";
  await assert.rejects(changeAdminPassword(pool, id, kept, { current: "wrong", next }, NOW), refused(/incorrect/));
  await assert.rejects(changeAdminPassword(pool, id, kept, { current: PASSWORD, next: PASSWORD }, NOW), refused(/différent/));
  await changeAdminPassword(pool, id, kept, { current: PASSWORD, next }, NOW);
  assert.equal((await getSessionAdmin(pool, kept, NOW))?.mustChangePassword, false);
  assert.equal(await getSessionAdmin(pool, other, NOW), null);
  assert.equal(await tryPassword(HELPER_EMAIL, PASSWORD), "wrong_credentials");

  await resetAdminPassword(pool, id, PASSWORD, NOW);
  assert.equal(await getSessionAdmin(pool, kept, NOW), null);
  const again: string = await signIn(HELPER_EMAIL, PASSWORD, minutesLater(4));
  assert.equal((await getSessionAdmin(pool, again, NOW))?.mustChangePassword, true);
  await deleteAdminAccount(pool, id);
  assert.equal(await getSessionAdmin(pool, again, NOW), null);
  assert.equal(await tryPassword(HELPER_EMAIL, PASSWORD), "wrong_credentials");
});

test("the main account follows ADMIN_EMAIL and cannot be deleted from the panel", async () => {
  process.env.ADMIN_EMAIL = MAIN_EMAIL;
  await setMainAdminPassword(pool, PASSWORD);
  const helperId: number = await createAdminAccount(pool, HELPER_EMAIL, PASSWORD, NOW);
  const mainId: number = (await listAdminAccounts(pool)).find((account) => account.isMain)?.id ?? 0;
  const token: string = await signIn(MAIN_EMAIL);
  const helperToken: string = await signIn(HELPER_EMAIL);
  await assert.rejects(deleteAdminAccount(pool, mainId), refused(/serveur/));
  await assert.rejects(resetAdminPassword(pool, mainId, PASSWORD), refused(/serveur/));

  process.env.ADMIN_EMAIL = HELPER_EMAIL;
  assert.equal(await getSessionAdmin(pool, token, NOW), null);
  assert.equal(await tryPassword(MAIN_EMAIL, PASSWORD), "wrong_credentials");
  assert.equal((await getSessionAdmin(pool, helperToken, NOW))?.isMain, true);
  await assert.rejects(deleteAdminAccount(pool, helperId), refused(/serveur/));
  await deleteAdminAccount(pool, mainId);
  assert.deepEqual((await listAdminAccounts(pool)).map((account) => account.email), [HELPER_EMAIL]);
});

test("a customer session never opens the panel", async () => {
  const { userId } = await verified();
  assert.equal(await getSessionAdmin(pool, await createCustomerSession(pool, userId, NOW), NOW), null);
});

test("the admin moves outside opening hours but never over another reservation", async () => {
  const first = await confirmed();
  await confirmed({ startMinute: 810, holderToken: "b".repeat(64) });
  await assert.rejects(moveByAdmin(pool, first.publicId, FRIDAY, 840, true, NOW), code("slot_unavailable"));
  await assert.rejects(moveByAdmin(pool, first.publicId, FRIDAY, 870, false, NOW), code("slot_too_close"));
  await assert.rejects(moveByAdmin(pool, first.publicId, "2027-01-10", 600, true, NOW), code("invalid_request"));
  await moveByAdmin(pool, first.publicId, FRIDAY, 870, true, NOW);
  await moveByAdmin(pool, first.publicId, "2027-01-18", 420, false, NOW);
  const moved = await getReservation(pool, first.publicId);
  assert.deepEqual([moved?.date, moved?.startMinute, moved?.endMinute], ["2027-01-18", 420, 480]);
  assert.deepEqual([moved?.customerMoves, moved?.calendarSequence], [0, 2]);
});

test("a cancellation by the farm frees the slot and gives 12 months", async () => {
  const { publicId, userId } = await confirmed();
  assert.equal(await postponeByFarm(pool, publicId, NOW), "2028-01-11");
  await assert.rejects(postponeByFarm(pool, publicId, NOW), code("move_not_allowed"));
  assert.ok((await getAvailableStarts(pool, 1, FRIDAY, 60, NOW)).includes(600));
  assert.deepEqual((await listReservations(pool, "todo", "", NOW)).lines.map((line) => line.publicId), [publicId]);
  await moveByCustomer(pool, publicId, userId, SATURDAY, 600, NOW);
  assert.equal((await getReservation(pool, publicId))?.customerMoves, 0);
  assert.equal(await cancelReservation(pool, publicId), true);
  assert.equal(await cancelReservation(pool, publicId), false);
});

test("the admin records bookings with the usual or a free price", async () => {
  const id: string = await createByAdmin(pool, MANUAL, NOW);
  const reservation = await getReservation(pool, id);
  assert.deepEqual([reservation?.status, reservation?.priceCents, reservation?.contact?.email], ["confirmed", 8000, ""]);
  await assert.rejects(createByAdmin(pool, MANUAL, NOW), code("slot_unavailable"));
  const large: ManualBooking = { ...MANUAL, date: SATURDAY, party: { ...PARTY, adults: 40 } };
  await assert.rejects(createByAdmin(pool, large, NOW), code("no_rate"));
  await createByAdmin(pool, { ...large, priceCents: 30000, isPaid: true }, NOW);
  await assert.rejects(createByAdmin(pool, { ...MANUAL, party: { ...PARTY, adults: NaN } }, NOW), code("invalid_request"));

  const payment = (await getPayment(pool, reservation?.id ?? 0)) as Payment;
  assert.equal(await refundPayment(pool, providerWith("paid"), payment, 100), "invalid_amount");
  assert.equal(await markPaidOnSite(pool, payment.id), true);
  assert.equal(await markPaidOnSite(pool, payment.id), false);
  assert.equal(await refundPayment(pool, providerWith("paid"), payment, 8000), "done");
});

test("refunds never exceed the payment and a refusal gives the amount back", async () => {
  delete process.env.MAIL_FROM;
  const publicId: string = await paying();
  await syncPayment(pool, providerWith("paid"), PAYMENT_ID, async () => {});
  const id: number = (await getReservation(pool, publicId))?.id ?? 0;
  const payment = (await getPayment(pool, id)) as Payment;
  const failing = (error: Error): PaymentProvider => ({ ...providerWith("paid"), refund: async () => { throw error; } });
  assert.equal(await refundPayment(pool, failing(new PaymentRefusedError("no balance")), payment, 8000), "refused");
  assert.equal(await refundPayment(pool, failing(new Error("timeout")), payment, 8000), "unknown");
  assert.equal((await getPayment(pool, id))?.refundedCents, 0);
  let calls: number = 0;
  const counting: PaymentProvider = { ...providerWith("paid"), refund: async () => { calls += 1; } };
  const results = await Promise.all(Array.from({ length: 4 }, () => refundPayment(pool, counting, payment, 5000)));
  assert.deepEqual([results.filter((result) => result === "done").length, calls], [1, 1]);
  assert.equal((await getPayment(pool, id))?.refundedCents, 5000);
  assert.equal(await refundPayment(pool, counting, payment, -1), "invalid_amount");
});

test("searches treat wildcards as plain text and hide abandoned holds", async () => {
  await createByAdmin(pool, MANUAL, NOW);
  await verified({ date: SATURDAY });
  assert.equal((await listReservations(pool, "upcoming", "pau", NOW)).total, 1);
  assert.equal((await listReservations(pool, "upcoming", "%", NOW)).total, 0);
  assert.equal((await listReservations(pool, "upcoming", "Test", NOW)).total, 0);
});

test("reservations are listed latest visit first, 20 per page", async () => {
  // 45 past visits, on different days
  const past: string[] = Array.from({ length: 45 }, (_, index) => new Date(Date.UTC(2026, 10, 1 + index)).toISOString().slice(0, 10));
  await createByAdmin(pool, MANUAL, NOW);
  await pool.query("INSERT INTO reservations (public_id, activity_id, status, date, start_minute, end_minute, price_cents) VALUES ?", [
    past.map((date, index) => [`past-${index}`, 1, index % 2 ? "confirmed" : "cancelled", date, 600, 660, 8000]),
  ]);
  await verified({ date: SATURDAY });
  const pages = await Promise.all([1, 2, 3, 99].map((page) => listReservations(pool, "all", "", NOW, page)));
  assert.deepEqual(pages.map(({ lines, page }) => [page, lines.length]), [[1, 20], [2, 20], [3, 6], [3, 6]]);
  assert.deepEqual([pages[0].total, pages[0].pageCount], [46, 3]);
  // The abandoned hold stays out
  assert.deepEqual(pages.slice(0, 3).flatMap(({ lines }) => lines.map((line) => line.date)), [FRIDAY, ...past.toReversed()]);
  // The coming visits start with the next one
  await createByAdmin(pool, { ...MANUAL, date: "2027-02-05" }, NOW);
  await createByAdmin(pool, { ...MANUAL, date: "2027-01-13" }, NOW);
  const coming = await listReservations(pool, "upcoming", "", NOW);
  assert.deepEqual(coming.lines.map((line) => line.date), ["2027-01-13", FRIDAY, "2027-02-05"]);
  const empty = await listReservations(pool, "todo", "", NOW, 5);
  assert.deepEqual([empty.lines.length, empty.page, empty.pageCount], [0, 1, 1]);
});

test("blocks and closures change the public calendar until removed", async () => {
  await createByAdmin(pool, MANUAL, NOW);
  assert.equal(await countReservations(pool, FRIDAY, FRIDAY, 630, 700), 1);
  assert.equal(await countReservations(pool, FRIDAY, FRIDAY, 660, 700), 0);
  await addBlock(pool, SATURDAY, 600, 720, "Calendly");
  assert.ok(!(await getAvailableStarts(pool, 1, SATURDAY, 60, NOW)).includes(600));
  const [block] = await listEntries(pool, "blocks", "2027-01-11");
  await removeEntry(pool, "blocks", block.id);
  assert.ok((await getAvailableStarts(pool, 1, SATURDAY, 60, NOW)).includes(600));
  await addClosure(pool, FRIDAY, "2027-01-20", "Vacances");
  assert.deepEqual(await getAvailableStarts(pool, 1, SATURDAY, 60, NOW), []);
  assert.equal((await listEntries(pool, "closures", "2027-01-20")).length, 1);
  assert.equal((await listEntries(pool, "closures", "2027-01-21")).length, 0);
});

test("choosing the same slot again does not use the customer's move", async () => {
  const { publicId, userId } = await confirmed();
  await assert.rejects(moveByCustomer(pool, publicId, userId, FRIDAY, 600, NOW), code("slot_unavailable"));
  assert.equal((await getReservation(pool, publicId))?.customerMoves, 0);
  // After a cancellation by the farm, the same slot is a valid choice
  await postponeByFarm(pool, publicId, NOW);
  await moveByCustomer(pool, publicId, userId, FRIDAY, 600, NOW);
});

test("customers only see their own bookings, abandoned holds excluded", async () => {
  const mine = await confirmed();
  await verified({ date: SATURDAY, holderToken: "b".repeat(64) });
  assert.deepEqual((await listCustomerReservations(pool, mine.userId)).map((item) => item.publicId), [mine.publicId]);
  assert.deepEqual(await listCustomerReservations(pool, mine.userId + 1), []);
});

const TEXTS: ActivityTexts = { title: "Traite", slug: "traite", summary: "Résumé", description: "Description", priceNote: "" };
const MILKING_RATE: Rate = {
  durationMinutes: 60, minPeople: 1, maxPeople: 6, maxChildren: null, baseCents: 7000, minimumCents: 0,
  includedChildren: 0, includedAdults: 0, extraChildCents: 0, extraAdultCents: 0, isDefault: true, notice: null,
};

test("a new page stays hidden until it has a rate, then can be booked", async () => {
  const id: number = await createActivity(pool, TEXTS);
  assert.equal(await getActivity(pool, "traite"), null);
  await assert.rejects(setActivityVisibility(pool, id, true), AdminError);
  await assert.rejects(createActivity(pool, TEXTS), AdminError);
  await assert.rejects(updateActivityTexts(pool, id, { ...TEXTS, slug: "visite" }, 1), AdminError);

  await saveRates(pool, id, false, [MILKING_RATE]);
  await setActivityVisibility(pool, id, true);
  await assert.rejects(saveRates(pool, id, false, []), AdminError);
  const { publicId, priceCents } = await createHold(pool, request({ slug: "traite" }), NOW);
  assert.equal(priceCents, 7000);

  // A new price never changes an existing reservation
  await saveRates(pool, id, false, [{ ...MILKING_RATE, baseCents: 9000 }]);
  assert.equal((await getReservation(pool, publicId))?.priceCents, 7000);
  await assert.rejects(deleteActivity(pool, id), AdminError);
  await pool.query("DELETE FROM reservations");
  await deleteActivity(pool, id);
  assert.equal(await getEditableActivity(pool, id), null);
});

test("a removed programme choice stays on past reservations", async () => {
  const id: number = await createActivity(pool, TEXTS);
  await saveRates(pool, id, false, [MILKING_RATE]);
  await setActivityVisibility(pool, id, true);
  await saveOptions(pool, id, ["Vaches", "Chèvres"]);
  const first = (await getActivity(pool, "traite"))?.options ?? [];
  const { publicId } = await createHold(pool, request({ slug: "traite", optionIds: [first[0].id] }), NOW);
  await saveOptions(pool, id, ["Chèvres", "Brebis"]);
  assert.deepEqual((await getReservation(pool, publicId))?.options, ["Vaches"]);
  // A choice that comes back keeps its identifier
  await saveOptions(pool, id, ["Vaches", "Chèvres"]);
  assert.deepEqual((await getActivity(pool, "traite"))?.options, first);
  await pool.query("DELETE FROM reservations");
  await deleteActivity(pool, id);
});

test("a replaced photo is deleted, a photo of the main site is not touched", async () => {
  const id: number = await createActivity(pool, TEXTS);
  const photoIds: string[] = [];
  for (const content of ["one", "two"]) {
    await savePhoto(pool, id, Buffer.from(content));
    photoIds.push((await getEditableActivity(pool, id))?.photoUrl?.replace("/photos/", "") ?? "");
  }
  assert.equal(await getPhoto(pool, photoIds[0]), null);
  assert.equal((await getPhoto(pool, photoIds[1]))?.toString(), "two");
  await deleteActivity(pool, id);
  assert.equal(await getPhoto(pool, photoIds[1]), null);
});

test("every programme choice starts with its description", async () => {
  for (const [slug, count] of [["anniversaire", 7], ["excursion-scolaire", 8], ["garderie", 5]] as const) {
    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT o.label, o.details, o.photo_url FROM activity_options o JOIN activities a ON a.id = o.activity_id WHERE a.slug = ? AND o.is_active", [slug],
    );
    assert.equal(rows.length, count);
    assert.deepEqual(rows.filter((row) => !row.details).map((row) => row.label), []);
    assert.deepEqual(rows.filter((row) => !row.photo_url).map((row) => row.label), slug === "excursion-scolaire" ? ["Plantes aromatiques"] : []);
  }
});

test("the farm changes the description and the photo of a choice", async () => {
  const id: number = await createActivity(pool, TEXTS);
  await saveOptions(pool, id, ["Vaches", "Chèvres"]);
  const read = async () => (await getEditableActivity(pool, id))!.options;
  const [cows, goats] = await read();
  assert.deepEqual([cows.details, cows.photoUrl], [null, null]);

  await saveOptionDetails(pool, id, cows.id, "Une visite de l'étable.");
  const photoIds: string[] = [];
  for (const content of ["one", "two"]) {
    await saveOptionPhoto(pool, id, cows.id, Buffer.from(content));
    photoIds.push((await read())[0].photoUrl!.replace("/photos/", ""));
  }
  assert.equal((await read())[0].details, "Une visite de l'étable.");
  assert.deepEqual((await read())[1], goats);
  assert.equal(await getPhoto(pool, photoIds[0]), null);
  assert.equal((await getPhoto(pool, photoIds[1]))?.toString(), "two");

  // A choice of another activity
  const [ponies] = await birthdayIds();
  await assert.rejects(saveOptionDetails(pool, id, ponies, "Test"), AdminError);
  await assert.rejects(saveOptionPhoto(pool, id, ponies, null), AdminError);

  await saveOptionDetails(pool, id, cows.id, "");
  await saveOptionPhoto(pool, id, cows.id, null);
  assert.deepEqual(await read(), [cows, goats]);
  assert.equal(await getPhoto(pool, photoIds[1]), null);

  // Deleting the page also deletes the photos of its hidden choices
  await saveOptionPhoto(pool, id, goats.id, Buffer.from("three"));
  const last: string = (await read())[1].photoUrl!.replace("/photos/", "");
  await saveOptions(pool, id, ["Vaches"]);
  await deleteActivity(pool, id);
  assert.equal(await getPhoto(pool, last), null);
});

test("hours and delays change the public calendar at once", async () => {
  const farmWeek = await getWeek(pool, null);
  const ownWeek = farmWeek.map((_, index) => (index === 4 ? [{ start: 540, end: 600 }] : []));
  await saveWeek(pool, 1, ownWeek);
  assert.deepEqual(await getAvailableStarts(pool, 1, FRIDAY, 60, NOW), [540]);
  assert.ok((await getAvailableStarts(pool, 2, FRIDAY, 60, NOW)).includes(600));
  await saveWeek(pool, 1, null);
  assert.ok((await getAvailableStarts(pool, 1, FRIDAY, 60, NOW)).includes(600));
  await assert.rejects(saveWeek(pool, null, null), AdminError);

  const { minNoticeHours, moveNoticeHours, bufferMinutes, holdMinutes } = await getSettings(pool);
  await saveDelays(pool, { minNoticeHours: 200, moveNoticeHours, bufferMinutes, holdMinutes });
  assert.deepEqual(await getAvailableStarts(pool, 1, FRIDAY, 60, NOW), []);
  await saveDelays(pool, { minNoticeHours, moveNoticeHours, bufferMinutes, holdMinutes });
});

/**
 * Keep calendar events in memory instead of calling a server.
 *
 * Return :
 * The client and its events by name (object)
 */
function fakeCalendar(): { client: CalendarClient; events: Map<string, string> } {
  const events: Map<string, string> = new Map();
  return {
    events,
    client: {
      list: async () => [...events.values()],
      put: async (name, ics) => { events.set(name, ics.replace(/\r\n /g, "")); },
      remove: async (name) => { events.delete(name); },
    },
  };
}

test("the farm's calendar follows confirmations, moves and cancellations", async () => {
  process.env.APP_URL = "https://reservation.example.com";
  const { client, events } = fakeCalendar();
  await verified({ startMinute: 810, holderToken: "b".repeat(64) });
  const { publicId } = await confirmed();
  // Only the confirmed reservation is copied, and only once
  assert.deepEqual(await syncCalendar(pool, client, NOW), { written: 1, removed: 0, failed: 0 });
  assert.deepEqual(await syncCalendar(pool, client, minutesLater(5)), { written: 0, removed: 0, failed: 0 });
  const event = (): string => events.get(`${publicId}.ics`) ?? "";
  assert.match(event(), /DTSTART:20270115T090000Z/);
  assert.match(event(), /SUMMARY:.*Test \(4 pers\.\)/);
  assert.match(event(), /0791234567/);
  assert.doesNotMatch(event(), /METHOD/);

  await moveByAdmin(pool, publicId, SATURDAY, 660, false, NOW);
  assert.equal((await syncCalendar(pool, client, NOW)).written, 1);
  assert.match(event(), /DTSTART:20270116T100000Z/);

  await postponeByFarm(pool, publicId, NOW);
  assert.deepEqual(await syncCalendar(pool, client, NOW), { written: 0, removed: 1, failed: 0 });
  assert.equal(events.size, 0);
  assert.equal((await syncCalendar(pool, client, NOW)).removed, 0);
  await moveByAdmin(pool, publicId, FRIDAY, 660, false, NOW);
  assert.equal((await syncCalendar(pool, client, NOW)).written, 1);
});

test("a comment is erased 12 months after the activity, also from the farm's calendar", async () => {
  process.env.APP_URL = "https://reservation.example.com";
  const { client, events } = fakeCalendar();
  const { publicId: old } = await confirmed();
  const { publicId: waiting } = await confirmed({ startMinute: 810, holderToken: "b".repeat(64) });
  await pool.query("UPDATE reservations SET comment = 'Allergie aux noix'");
  await syncCalendar(pool, client, NOW);
  assert.match(events.get(`${old}.ics`) ?? "", /Allergie/);
  await pool.query("UPDATE reservations SET status = 'to_reschedule', reschedule_until = '2028-01-20' WHERE public_id = ?", [waiting]);
  const comment = async (publicId: string): Promise<string | undefined> => (await getReservation(pool, publicId))?.contact?.comment;

  // The activity takes place on 15 January 2027
  assert.equal((await deleteExpiredData(pool, new Date("2028-01-15T11:00:00Z"))).comments, 0);
  const later = new Date("2028-01-16T11:00:00Z");
  assert.equal((await deleteExpiredData(pool, later)).comments, 1);
  assert.equal(await comment(old), "");
  assert.equal(await comment(waiting), "Allergie aux noix");
  assert.equal((await getReservation(pool, old))?.contact?.name, "Test");

  assert.equal((await syncCalendar(pool, client, later)).written, 1);
  assert.match(events.get(`${old}.ics`) ?? "", /0791234567/);
  assert.doesNotMatch(events.get(`${old}.ics`) ?? "", /Allergie/);
  assert.equal((await syncCalendar(pool, client, later)).written, 0);
  // The time to choose another date is over
  assert.equal((await deleteExpiredData(pool, new Date("2028-01-21T11:00:00Z"))).comments, 1);
  assert.equal(await comment(waiting), "");
});

test("a calendar failure is repeated later, and past reservations are left alone", async () => {
  process.env.APP_URL = "https://reservation.example.com";
  const { client, events } = fakeCalendar();
  await confirmed();
  const broken: CalendarClient = { ...client, put: async () => { throw new Error("server down"); } };
  assert.equal((await syncCalendar(pool, broken, NOW)).failed, 1);
  assert.equal((await syncCalendar(pool, client, minutesLater(7 * 1440))).written, 0);
  const results = await Promise.all([syncCalendar(pool, client, NOW), syncCalendar(pool, client, NOW)]);
  assert.equal(results[0].written + results[1].written, 1);
  assert.equal(events.size, 1);
});

test("the calendar settings are optional, complete and encrypted", () => {
  const settings = { CALDAV_URL: "https://sync.example.com/calendars/a", CALDAV_USER: "a", CALDAV_PASSWORD: "b" };
  assert.equal(createCalendarClient({}), null);
  assert.ok(createCalendarClient(settings));
  assert.throws(() => createCalendarClient({ ...settings, CALDAV_PASSWORD: "" }));
  assert.throws(() => createCalendarClient({ ...settings, CALDAV_URL: "http://sync.example.com/calendars/a" }));
});

/**
 * Write an event as an online calendar gives it back.
 *
 * Args :
 * uid (string): identifier of the event.
 * lines (string[]): other properties, such as the start and the end.
 *
 * Return :
 * The content of the file (string)
 */
const onlineEvent = (uid: string, ...lines: string[]): string =>
  ["BEGIN:VCALENDAR", "BEGIN:VEVENT", `UID:${uid}`, ...lines, "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
const FRIDAY_MORNING: string[] = ["SUMMARY:Vétérinaire", "DTSTART:20270115T090000Z", "DTEND:20270115T100000Z"];
const FRIDAY_CLOSED: string[] = ["SUMMARY:Vacances", "DTSTART;VALUE=DATE:20270115", "DTEND;VALUE=DATE:20270116"];
const noMail = async (): Promise<void> => assert.fail("no email expected");

test("an event added by hand blocks the site until it is moved or deleted", async () => {
  const { client, events } = fakeCalendar();
  events.set("a", onlineEvent("a", ...FRIDAY_MORNING));
  events.set("site", onlineEvent("ferme-1@fermelesbiolles.ch", "DTSTART:20270116T090000Z", "DTEND:20270116T100000Z"));
  assert.deepEqual(await importBlocks(pool, client, noMail, NOW), { added: 1, removed: 0, failed: 0 });
  assert.deepEqual(await importBlocks(pool, client, noMail, NOW), { added: 0, removed: 0, failed: 0 });
  // Busy from 10:00 to 11:00, and the margin removes 11:00
  assert.ok(!(await getAvailableStarts(pool, 1, FRIDAY, 60, NOW)).some((start) => start < 690));
  await assert.rejects(createHold(pool, request(), NOW), code("slot_unavailable"));
  await assert.rejects(createByAdmin(pool, { ...MANUAL, date: FRIDAY, startMinute: 600 }, NOW), code("slot_unavailable"));
  assert.ok((await getAvailableStarts(pool, 1, SATURDAY, 60, NOW)).includes(600));
  assert.deepEqual(await getLastCalendarRead(pool), NOW);

  events.set("a", onlineEvent("a", "DTSTART:20270116T090000Z", "DTEND:20270116T100000Z"));
  assert.deepEqual(await importBlocks(pool, client, noMail, NOW), { added: 1, removed: 1, failed: 0 });
  assert.ok((await getAvailableStarts(pool, 1, FRIDAY, 60, NOW)).includes(600));
  assert.ok(!(await getAvailableStarts(pool, 1, SATURDAY, 60, NOW)).includes(600));
  events.delete("a");
  assert.equal((await importBlocks(pool, client, noMail, NOW))?.removed, 1);
  assert.ok((await getAvailableStarts(pool, 1, SATURDAY, 60, NOW)).includes(600));
});

test("an all-day event closes the day to customers, not to the admin", async () => {
  const { client, events } = fakeCalendar();
  events.set("a", onlineEvent("a", "SUMMARY:Vacances", "TRANSP:TRANSPARENT", "DTSTART;VALUE=DATE:20270115", "DTEND;VALUE=DATE:20270117"));
  await importBlocks(pool, client, noMail, NOW);
  assert.deepEqual(await getAvailableStarts(pool, 1, FRIDAY, 60, NOW), []);
  assert.deepEqual(await getAvailableStarts(pool, 1, SATURDAY, 60, NOW), []);
  await createByAdmin(pool, { ...MANUAL, date: FRIDAY }, NOW);
  const [block, ...others] = await listOnlineBlocks(pool, "2027-01-11");
  assert.equal(others.length, 0);
  assert.deepEqual(
    { date: block.date, dateTo: block.dateTo, startMinute: block.startMinute, label: block.label, conflicts: block.conflicts },
    { date: FRIDAY, dateTo: SATURDAY, startMinute: null, label: "Vacances", conflicts: 1 },
  );
  // The admin chose this reservation knowingly
  await importBlocks(pool, client, noMail, NOW);
});

test("a calendar that cannot be read keeps the known blocks", async () => {
  const { client, events } = fakeCalendar();
  events.set("a", onlineEvent("a", ...FRIDAY_MORNING));
  await importBlocks(pool, client, noMail, NOW);
  const broken: CalendarClient = { ...client, list: async () => { throw new Error("server down"); } };
  await assert.rejects(importBlocks(pool, broken, noMail, NOW));
  events.clear();
  events.set("b", onlineEvent("b", "DTSTART:tomorrow"));
  events.set("c", onlineEvent("c", "DTSTART:20270116T090000Z", "DTEND:20270116T100000Z"));
  assert.deepEqual(await importBlocks(pool, client, noMail, NOW), { added: 1, removed: 0, failed: 1 });
  assert.equal((await listOnlineBlocks(pool, "2027-01-11")).length, 2);
});

test("the farm receives one email about a reservation overlapped by an event", async () => {
  process.env.APP_URL = "https://reservation.example.com";
  process.env.MAIL_FROM = "farm@example.com";
  const mails: Mail[] = [];
  const send = async (mail: Mail): Promise<void> => { mails.push(mail); };
  const { client, events } = fakeCalendar();
  const { publicId } = await verified();
  events.set("a", onlineEvent("a", ...FRIDAY_CLOSED));
  // The customer may still pay, so the alert waits
  await importBlocks(pool, client, send, NOW);
  assert.equal(mails.length, 0);
  await lockForPayment(pool, publicId, TOKEN, NOW);
  await settlePayment(pool, publicId, true);

  const refuse = async (): Promise<void> => { throw new Error("mail server down"); };
  assert.equal((await importBlocks(pool, client, refuse, NOW))?.failed, 1);
  await importBlocks(pool, client, send, NOW);
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, "farm@example.com");
  assert.match(mails[0].text, /Vacances/);
  assert.ok(mails[0].text.includes(`/admin/reservations/${publicId}`));
  // A new title is not a new conflict
  events.set("a", onlineEvent("a", "SUMMARY:Fermé", ...FRIDAY_CLOSED.slice(1)));
  await importBlocks(pool, client, send, NOW);
  assert.equal(mails.length, 1);
  assert.equal((await listOnlineBlocks(pool, "2027-01-11"))[0].label, "Fermé");
  assert.equal((await getReservation(pool, publicId))?.status, "confirmed");
});

test("the calendar is read with one request, and a refusal is an error", async () => {
  const received: { method?: string; depth?: unknown; body: string }[] = [];
  let status: number = 207;
  const server = createServer(async (incoming, response) => {
    let body: string = "";
    for await (const chunk of incoming) body += chunk;
    received.push({ method: incoming.method, depth: incoming.headers.depth, body });
    response.writeHead(status).end('<?xml version="1.0"?><d:multistatus xmlns:d="DAV:"/>');
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const { port } = server.address() as AddressInfo;
    const client = createCalendarClient({ CALDAV_URL: `http://127.0.0.1:${port}/farm`, CALDAV_USER: "a", CALDAV_PASSWORD: "b" });
    assert.deepEqual(await client?.list(NOW, minutesLater(60)), []);
    assert.equal(received[0].method, "REPORT");
    assert.equal(received[0].depth, "1");
    assert.match(received[0].body, /<c:expand start="20270111T090000Z" end="20270111T100000Z"\/>/);
    status = 200;
    await assert.rejects(async () => client?.list(NOW, minutesLater(60)));
  } finally {
    server.close();
  }
});

test("cancelling a period frees the chosen reservations, blocks the slots and can be repeated", async () => {
  const inside = await verified();
  await lockForPayment(pool, inside.publicId, TOKEN, NOW);
  await settlePayment(pool, inside.publicId, true);
  const later = await verified({ startMinute: 810, holderToken: "b".repeat(64) });
  await lockForPayment(pool, later.publicId, "b".repeat(64), NOW);
  await settlePayment(pool, later.publicId, true);
  const { publicId: heldId } = await createHold(pool, request({ date: SATURDAY, holderToken: "c".repeat(64) }), NOW);

  const period: CancelledPeriod = { dateFrom: FRIDAY, dateTo: SATURDAY, startMinute: 540, endMinute: 720 };
  assert.deepEqual((await listAffected(pool, period, NOW)).map((item) => item.publicId), [inside.publicId]);
  // An unticked reservation stays, and one outside the hours is refused even when asked for
  assert.equal(await cancelPeriod(pool, period, [later.publicId], "", NOW), 0);
  assert.equal((await getReservation(pool, inside.publicId))?.status, "confirmed");
  assert.equal((await getReservation(pool, heldId))?.status, "released");

  assert.equal(await cancelPeriod(pool, period, [inside.publicId, later.publicId], "Malade", NOW), 1);
  const cancelled = await getReservation(pool, inside.publicId);
  assert.equal(cancelled?.status, "to_reschedule");
  assert.equal(cancelled?.rescheduleUntil, "2028-01-11");
  assert.equal((await getReservation(pool, later.publicId))?.status, "confirmed");
  assert.equal((await listEntries(pool, "blocks", FRIDAY)).length, 2);
  await assert.rejects(createHold(pool, request(), NOW));

  // The customer stays in the list until they choose another date
  assert.equal((await listAffected(pool, period, NOW))[0].status, "to_reschedule");
  await moveByCustomer(pool, inside.publicId, inside.userId, "2027-01-20", 600, NOW);
  assert.deepEqual(await listAffected(pool, period, NOW), []);
});

test("the cancellation email has a default text with its variables", async () => {
  const { subject, body } = await getCancellationTemplate(pool);
  assert.match(subject, /annulée/);
  for (const name of ["{date}", "{heures}", "{lien}"]) assert.ok(body.includes(name), name);
});

/**
 * Create subscribers and a newsletter ready to leave.
 *
 * Args :
 * count (number): number of subscribers.
 *
 * Return :
 * The identifiers of the newsletter and subscribers (Promise<{ id: number; userIds: number[] }>)
 */
async function queued(count: number): Promise<{ id: number; userIds: number[] }> {
  const userIds: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const userId: number = await ensureCustomer(pool, `reader${index}@example.com`, NOW);
    await setSubscription(pool, userId, true, NOW);
    userIds.push(userId);
  }
  const id: number = await createNewsletter(pool, { subject: "Nouvelles", body: "Bonjour", buttonLabel: null, buttonUrl: null }, NOW);
  assert.equal(await queueNewsletter(pool, id, NOW), count);
  return { id, userIds };
}

test("each subscriber gets a newsletter once, even in parallel", async () => {
  await ensureCustomer(pool, "other@example.com", NOW);
  const { id } = await queued(4);
  const sent: string[] = [];
  const send = async (mail: Mail): Promise<void> => void sent.push(mail.to);
  await Promise.all([sendNewsletters(pool, send, 100, NOW), sendNewsletters(pool, send, 100, NOW)]);
  assert.deepEqual(sent.sort(), [0, 1, 2, 3].map((index) => `reader${index}@example.com`));
  const newsletter = await getNewsletter(pool, id);
  assert.deepEqual([newsletter?.total, newsletter?.sent, newsletter?.pending], [4, 4, 0]);
  await assert.rejects(updateNewsletter(pool, id, { subject: "x", body: "x", buttonLabel: null, buttonUrl: null }), AdminError);
  await assert.rejects(deleteNewsletter(pool, id), AdminError);
});

test("newsletters respect the limit of 24 hours", async () => {
  await queued(3);
  const send = async (): Promise<void> => {};
  assert.equal((await sendNewsletters(pool, send, 2, NOW)).sent, 2);
  assert.equal((await sendNewsletters(pool, send, 2, minutesLater(60))).sent, 0);
  assert.equal((await sendNewsletters(pool, send, 2, minutesLater(24 * 60 + 1))).sent, 1);
});

test("someone who unsubscribes while emails leave gets nothing", async () => {
  const { userIds } = await queued(3);
  await setSubscription(pool, userIds[0], false);
  const sent: string[] = [];
  await sendNewsletters(pool, async (mail) => {
    sent.push(mail.to);
    await setSubscription(pool, userIds[2], false);
  }, 100, NOW);
  assert.deepEqual(sent, ["reader1@example.com"]);
});

test("a failing address is tried 3 times, a server failure stops the run", async () => {
  await queued(1);
  const fail = async (): Promise<void> => { throw new Error("refused"); };
  for (const expected of [1, 1, 1, 0]) assert.equal((await sendNewsletters(pool, fail, 100, NOW)).failed, expected);
  await pool.query("DELETE FROM newsletters");
  await queued(5);
  assert.equal((await sendNewsletters(pool, fail, 100, NOW)).failed, 3);
});

test("a stopped newsletter that nobody received becomes a draft again", async () => {
  const { id } = await queued(2);
  assert.equal(await stopNewsletter(pool, id), 2);
  assert.equal((await getNewsletter(pool, id))?.isDraft, true);
  await queueNewsletter(pool, id, NOW);
  await sendNewsletters(pool, async () => {}, 1, NOW);
  assert.equal(await stopNewsletter(pool, id), 1);
  assert.equal((await getNewsletter(pool, id))?.isDraft, false);
});

test("a new address gets one account, subscribed only on request", async () => {
  const userId: number = await ensureCustomer(pool, "new@example.com", NOW);
  assert.equal(await ensureCustomer(pool, "new@example.com", NOW), userId);
  assert.equal(await isSubscribed(pool, userId), false);
  const otherId: number = await ensureCustomer(pool, "second@example.com", NOW);
  await setSubscription(pool, userId, true, NOW);
  assert.deepEqual([await isSubscribed(pool, userId), await isSubscribed(pool, otherId)], [true, false]);
  assert.equal(await countSubscribers(pool), 1);
});

const VOUCHER: ManualVoucher = {
  formula: { activityId: 1, durationMinutes: 60, party: PARTY }, valueCents: null, isGift: false, name: "Paul",
  email: "paul@example.com", phone: "", recipientMessage: "Joyeux anniversaire", farmNote: "Payé en espèces", expiresOn: null,
};
const OTHER_TOKEN = "b".repeat(64);

/**
 * Create a voucher in the panel and read it.
 *
 * Args :
 * changes (Partial<ManualVoucher>): differences from the default voucher.
 *
 * Return :
 * The voucher and its code (Promise<{ voucher: Voucher; code: string }>)
 */
async function voucherWith(changes: Partial<ManualVoucher> = {}): Promise<{ voucher: Voucher; code: string }> {
  const voucher = (await getVoucher(pool, await createVoucher(pool, { ...VOUCHER, ...changes }, NOW), NOW)) as Voucher;
  return { voucher, code: voucher.code as string };
}

/**
 * Book with a voucher that pays everything.
 *
 * Args :
 * changes (Partial<HoldRequest>): differences from the default request.
 *
 * Return :
 * The reservation and customer identifiers (Promise<{ publicId: string; userId: number }>)
 */
async function bookedWith(changes: Partial<HoldRequest>): Promise<{ publicId: string; userId: number }> {
  const result = await verified(changes);
  await confirmWithVoucher(pool, result.publicId, changes.holderToken ?? TOKEN, async () => {}, NOW);
  return result;
}

/**
 * Buy a voucher online, up to the payment page.
 *
 * Return :
 * The voucher and buyer identifiers (Promise<{ publicId: string; userId: number }>)
 */
async function buying(): Promise<{ publicId: string; userId: number }> {
  const publicId: string = await createDraft(
    pool, { slug: "visite", durationMinutes: 60, party: PARTY, recipientMessage: "Bravo <b>", holderToken: TOKEN }, NOW,
  );
  await saveBuyer(pool, publicId, TOKEN, { name: "Marie", email: "marie@example.com", phone: "0791234567", comment: "Note" }, false, NOW);
  const userId: number = await attachBuyer(pool, publicId, TOKEN, "marie@example.com", NOW);
  await startVoucherPayment(pool, providerWith("open"), publicId, TOKEN, NOW);
  return { publicId, userId };
}

const viewOf = async (view: VoucherView, now: Date = NOW): Promise<number> => (await listVouchers(pool, view, "", now)).length;

test("a paid voucher gets one code and each email leaves once, even in parallel", async () => {
  process.env.MAIL_FROM = "farm@example.com";
  const { publicId, userId } = await buying();
  assert.equal((await getVoucher(pool, publicId))?.code, null);
  assert.equal(await getActiveDraft(pool, TOKEN, NOW), null);
  const mails: Mail[] = [];
  const send = async (mail: Mail): Promise<void> => { mails.push(mail); };
  await Promise.all(Array.from({ length: 5 }, () => syncPayment(pool, providerWith("paid"), PAYMENT_ID, send)));
  const voucher = (await getVoucher(pool, publicId)) as Voucher;
  assert.deepEqual([voucher.status, voucher.valueCents, voucher.farmNote], ["active", 8000, "Note"]);
  assert.deepEqual(mails.map((mail) => mail.to).sort(), ["farm@example.com", "marie@example.com"]);
  const own: Mail | undefined = mails.find((mail) => mail.to === "marie@example.com");
  assert.ok(own?.text.includes(voucher.code as string) && own.html.includes("Bravo &lt;b&gt;"));
  assert.ok(!own?.text.includes("Note"));
  assert.deepEqual(own?.attachments?.map((file) => [file.filename, String(file.content).slice(0, 5)]), [["bon-ferme-les-biolles.pdf", "%PDF-"]]);
  assert.equal(mails.find((mail) => mail.to === "farm@example.com")?.attachments, undefined);
  assert.deepEqual((await listCustomerVouchers(pool, userId)).map((item) => item.publicId), [publicId]);
  await syncPayment(pool, providerWith("paid"), PAYMENT_ID, send);
  assert.equal((await getVoucher(pool, publicId))?.code, voucher.code);
  assert.equal(mails.length, 2);
});

test("a failed purchase gives no code, late money still does", async () => {
  delete process.env.MAIL_FROM;
  const { publicId } = await buying();
  await syncPayment(pool, providerWith("expired"), PAYMENT_ID, async () => assert.fail("no email expected"));
  assert.deepEqual([(await getVoucher(pool, publicId))?.status, (await getVoucher(pool, publicId))?.code], ["released", null]);
  await syncPayment(pool, providerWith("paid"), PAYMENT_ID, async () => {});
  assert.equal((await getVoucher(pool, publicId))?.status, "active");
});

test("the recurring task recovers purchases and deletes unpaid ones", async () => {
  delete process.env.MAIL_FROM;
  const { publicId } = await buying();
  assert.equal((await processPendingPayments(pool, providerWith("paid"), async () => {}, NOW)).checked, 1);
  assert.equal((await getVoucher(pool, publicId))?.status, "active");
  await createDraft(pool, { slug: "visite", durationMinutes: 60, party: PARTY, recipientMessage: "", holderToken: OTHER_TOKEN }, NOW);
  assert.equal((await deleteExpiredData(pool, minutesLater(31 * 24 * 60))).vouchers, 1);
  assert.equal((await getVoucher(pool, publicId))?.status, "active");
});

test("a purchase needs a real formula and a verified address", async () => {
  const draft = { slug: "visite", durationMinutes: 60, party: PARTY, recipientMessage: "", holderToken: TOKEN };
  await assert.rejects(createDraft(pool, { ...draft, durationMinutes: 45 }, NOW), code("invalid_request"));
  await assert.rejects(createDraft(pool, { ...draft, recipientMessage: "a".repeat(301) }, NOW), code("invalid_request"));
  const publicId: string = await createDraft(pool, draft, NOW);
  await assert.rejects(startVoucherPayment(pool, providerWith("open"), publicId, TOKEN, NOW), code("hold_expired"));
  await assert.rejects(startVoucherPayment(pool, providerWith("open"), publicId, OTHER_TOKEN, NOW), code("hold_expired"));
});

test("a voucher bought with a simulated payment is refused in live mode", async () => {
  delete process.env.MAIL_FROM;
  const key: string | undefined = process.env.MOLLIE_API_KEY;
  const { publicId } = await buying();
  await syncPayment(pool, providerWith("paid"), PAYMENT_ID, async () => {});
  const typed: string = (await getVoucher(pool, publicId))?.code ?? "";
  try {
    process.env.MOLLIE_API_KEY = "test_abc";
    assert.ok("voucher" in (await findUsableVoucher(pool, typed, null, NOW)));
    process.env.MOLLIE_API_KEY = "live_abc";
    assert.deepEqual(await findUsableVoucher(pool, typed, null, NOW), { refusal: "test" });
  } finally {
    if (key === undefined) delete process.env.MOLLIE_API_KEY;
    else process.env.MOLLIE_API_KEY = key;
  }
});

test("only one of many simultaneous bookings uses a voucher", async () => {
  const { code: voucherCode } = await voucherWith();
  const attempts = await Promise.allSettled(OPEN_DATES.map((date, index) =>
    createHold(pool, request({ date, voucherCode, holderToken: String(index).padStart(32, "0") }), NOW)));
  assert.equal(attempts.filter((attempt) => attempt.status === "fulfilled").length, 1);
  for (const attempt of attempts) if (attempt.status === "rejected") assert.equal(attempt.reason.code, "voucher_unusable");
});

test("an expired hold gives the voucher back, and its own browser can choose again", async () => {
  const { code: voucherCode } = await voucherWith();
  await createHold(pool, request({ voucherCode }), NOW);
  await createHold(pool, request({ voucherCode, startMinute: 660 }), NOW);
  assert.ok("voucher" in (await findUsableVoucher(pool, voucherCode, TOKEN, NOW)));
  assert.deepEqual(await findUsableVoucher(pool, voucherCode, OTHER_TOKEN, NOW), { refusal: "in_use" });
  await createHold(pool, request({ voucherCode, date: SATURDAY, holderToken: OTHER_TOKEN }), minutesLater(15));
});

test("a voucher confirms without payment and works once", async () => {
  process.env.MAIL_FROM = "farm@example.com";
  const { voucher, code: voucherCode } = await voucherWith();
  const { publicId } = await verified({ voucherCode });
  await assert.rejects(confirmWithVoucher(pool, publicId, OTHER_TOKEN, async () => {}, NOW), code("hold_expired"));
  // A mail failure never undoes the booking, the recurring task tries again
  await confirmWithVoucher(pool, publicId, TOKEN, async () => { throw new Error("SMTP down"); }, NOW);
  assert.equal((await getReservation(pool, publicId))?.status, "confirmed");
  const mails: Mail[] = [];
  const send = async (mail: Mail): Promise<void> => { mails.push(mail); };
  assert.equal((await processPendingPayments(pool, providerWith("paid"), send, NOW)).checked, 1);
  assert.equal((await processPendingPayments(pool, providerWith("paid"), send, NOW)).checked, 0);
  assert.equal(mails.length, 2);
  await assert.rejects(createHold(pool, request({ voucherCode, date: SATURDAY }), NOW), code("voucher_unusable"));
  assert.deepEqual([await viewOf("valid"), await viewOf("used")], [0, 1]);
  await assert.rejects(setVoucherDisabled(pool, voucher.publicId, true, NOW), AdminError);
  await assert.rejects(refundVoucher(pool, providerWith("paid"), voucher.publicId, NOW), AdminError);
});

test("extras are paid online, a smaller formula costs nothing", async () => {
  const { code: voucherCode } = await voucherWith();
  const { publicId } = await verified({ voucherCode, durationMinutes: 90 });
  await assert.rejects(confirmWithVoucher(pool, publicId, TOKEN, async () => {}, NOW), code("hold_expired"));
  const amounts: number[] = [];
  const provider: PaymentProvider = {
    ...providerWith("open"),
    create: async (payment) => { amounts.push(payment.amountCents); return providerWith("open").create(payment); },
  };
  await startPayment(pool, provider, publicId, TOKEN, NOW);
  assert.deepEqual(amounts, [4000]);

  const { code: large } = await voucherWith({ formula: { activityId: 1, durationMinutes: 120, party: PARTY } });
  const smaller = await bookedWith({ voucherCode: large, date: SATURDAY, holderToken: OTHER_TOKEN });
  const reservation = await getReservation(pool, smaller.publicId);
  assert.deepEqual([reservation?.priceCents, reservation?.voucher?.coveredCents], [8000, 8000]);
});

test("a voucher follows its activity, its end date and its state", async () => {
  const { voucher, code: voucherCode } = await voucherWith({ expiresOn: FRIDAY });
  await assert.rejects(createHold(pool, request({ voucherCode, slug: "alpagas" }), NOW), code("voucher_unusable"));
  await assert.rejects(createHold(pool, request({ voucherCode, date: SATURDAY }), NOW), code("voucher_too_late"));
  assert.deepEqual(await findUsableVoucher(pool, voucherCode, null, minutesLater(6 * 24 * 60)), { refusal: "expired" });
  assert.equal(await viewOf("expired", minutesLater(6 * 24 * 60)), 1);
  await setVoucherDisabled(pool, voucher.publicId, true, NOW);
  assert.deepEqual(await findUsableVoucher(pool, voucherCode, null, NOW), { refusal: "disabled" });
  await setVoucherDisabled(pool, voucher.publicId, false, NOW);
  await updateVoucher(pool, voucher.publicId, { expiresOn: SATURDAY, recipientMessage: "", farmNote: "" }, NOW);
  const { publicId, userId } = await bookedWith({ voucherCode });
  // The customer cannot escape the end date by moving, unless the farm cancelled
  await assert.rejects(moveByCustomer(pool, publicId, userId, "2027-01-20", 600, NOW), code("voucher_too_late"));
  await postponeByFarm(pool, publicId, NOW);
  await moveByCustomer(pool, publicId, userId, "2027-01-20", 600, NOW);
  assert.deepEqual(await findUsableVoucher(pool, "ABCD", null, NOW), { refusal: "unknown" });
});

test("a discount works on any activity and never pays anything back", async () => {
  const { code: voucherCode } = await voucherWith({ formula: null, valueCents: 2000, isGift: true });
  const { publicId } = await verified({ voucherCode, slug: "alpagas" });
  assert.equal((await getReservation(pool, publicId))?.voucher?.coveredCents, 2000);
  const { voucher, code: large } = await voucherWith({ formula: null, valueCents: 50000, isGift: true });
  const free = await bookedWith({ voucherCode: large, date: SATURDAY, holderToken: OTHER_TOKEN });
  assert.equal((await getReservation(pool, free.publicId))?.voucher?.coveredCents, 8000);
  assert.equal(await getVoucherPayment(pool, voucher.id), null);
  await assert.rejects(voucherWith({ formula: null, valueCents: 0 }), AdminError);
  await assert.rejects(voucherWith({ formula: { activityId: 1, durationMinutes: 45, party: PARTY } }), AdminError);
});

test("the farm decides whether a cancellation gives the voucher back", async () => {
  const { code: voucherCode } = await voucherWith();
  const kept = await bookedWith({ voucherCode });
  await cancelReservation(pool, kept.publicId, true);
  const lost = await bookedWith({ voucherCode });
  await cancelReservation(pool, lost.publicId);
  assert.deepEqual(await findUsableVoucher(pool, voucherCode, null, NOW), { refusal: "used" });
});

test("a refunded voucher stops working, a refusal by Mollie keeps it", async () => {
  delete process.env.MAIL_FROM;
  const { publicId } = await buying();
  await syncPayment(pool, providerWith("paid"), PAYMENT_ID, async () => {});
  const failing = (error: Error): PaymentProvider => ({ ...providerWith("paid"), refund: async () => { throw error; } });
  await assert.rejects(refundVoucher(pool, failing(new PaymentRefusedError("no balance")), publicId, NOW), AdminError);
  assert.equal((await getVoucher(pool, publicId))?.isDisabled, false);
  // Nobody knows whether the money left, so the voucher stays blocked
  await assert.rejects(refundVoucher(pool, failing(new Error("timeout")), publicId, NOW), AdminError);
  assert.equal((await getVoucher(pool, publicId))?.isDisabled, true);
  assert.equal(await refundVoucher(pool, providerWith("paid"), publicId, NOW), 8000);
  await assert.rejects(refundVoucher(pool, providerWith("paid"), publicId, NOW), AdminError);
  await assert.rejects(setVoucherDisabled(pool, publicId, false, NOW), AdminError);
});

test("the activity of a voucher changes for the same value only", async () => {
  const { code: voucherCode } = await voucherWith();
  const { publicId } = await bookedWith({ voucherCode });
  const before = (await getReservation(pool, publicId))!;
  const formulas = await listEquivalentFormulas(pool, before);
  assert.ok(formulas.some((formula) => formula.activityId === 4 && formula.durationMinutes === 60));
  assert.ok(!formulas.some((formula) => formula.activityId === 1));
  const choice = { activityId: 4, durationMinutes: 60, date: FRIDAY, startMinute: 600, allowClose: false };
  await assert.rejects(changeActivity(pool, publicId, { ...choice, activityId: 5, durationMinutes: 90 }, NOW), code("no_rate"));
  await changeActivity(pool, publicId, choice, NOW);
  const changed = await getReservation(pool, publicId);
  assert.deepEqual([changed?.slug, changed?.priceCents, changed?.calendarSequence], ["alpagas", 8000, 1]);

  const plain = await confirmed({ date: SATURDAY, holderToken: OTHER_TOKEN });
  await assert.rejects(changeActivity(pool, plain.publicId, { ...choice, date: SATURDAY }, NOW), code("move_not_allowed"));
});

test("one matching detail is enough to be banned", async () => {
  const nobody: Identity = { name: "", email: "", phone: "" };
  const id: number = await createBan(pool, { name: "Zoé Dupont-Rey", email: "zoe@example.com", phone: "079 555 44 33" }, "Impolie", NOW);
  assert.equal((await findBan(pool, { ...nobody, name: "dupont rey ZOE" }))?.id, id);
  assert.equal((await findBan(pool, { ...nobody, email: "zoe@example.com" }))?.id, id);
  assert.equal((await findBan(pool, { ...nobody, phone: "+41 (0)79 555 44 33" }))?.id, id);
  assert.equal(await findBan(pool, { name: "Zoé Dupont", email: "z@example.com", phone: "079 555 44 34" }), null);
  assert.deepEqual((await listBans(pool))[0].createdAt, NOW);

  // Details left empty never match another empty value
  await createBan(pool, { ...nobody, email: "only@example.com" }, "", NOW);
  assert.equal(await findBan(pool, nobody), null);
  await assert.rejects(createBan(pool, nobody, "", NOW), AdminError);
  await assert.rejects(createBan(pool, { ...nobody, name: "--" }, "", NOW), AdminError);
  await assert.rejects(createBan(pool, { ...nobody, email: "only@example.com" }, "", NOW), AdminError);

  await deleteBan(pool, id);
  assert.equal(await findBan(pool, { ...nobody, name: "Zoé Dupont-Rey" }), null);
  assert.equal((await listBans(pool)).length, 1);
});

test("a ban lists the upcoming reservations without changing them", async () => {
  const { publicId } = await confirmed();
  await createBan(pool, { name: "", email: "", phone: "+41 79 123 45 67" }, "", NOW);
  await createBan(pool, { name: "Autre Personne", email: "", phone: "" }, "", NOW);
  const bans: Ban[] = await listBans(pool);
  const upcoming = await listBannedUpcoming(pool, bans, NOW);
  assert.deepEqual([...upcoming.values()].map((items) => items.map((item) => item.publicId)), [[publicId]]);
  assert.equal((await getReservation(pool, publicId))?.status, "confirmed");
  assert.equal((await listBannedUpcoming(pool, bans, new Date("2027-01-16T09:00:00Z"))).size, 0);
});

test("the message for banned people can be changed", async () => {
  const usual = "Une erreur s'est produite, veuillez réessayer plus tard";
  assert.equal(await getBannedMessage(pool), usual);
  await saveBannedMessage(pool, "Contactez la ferme.");
  assert.equal(await getBannedMessage(pool), "Contactez la ferme.");
  await saveBannedMessage(pool, usual);
});

const NEXT_SATURDAY = "2027-01-23";
const FAMILY: Party = { babies: 1, children: 3, juniors: 0, teens: 0, adults: 2 };
const morning = (changes: Partial<HoldRequest> = {}): HoldRequest =>
  request({ slug: "samedi-matin", date: SATURDAY, startMinute: 570, durationMinutes: 120, party: FAMILY, ...changes });
const tokenOf = (index: number): string => String(index).padStart(32, "0");
const sessionOn = async (date: string, now: Date = NOW): Promise<Session> => (await listSessions(pool, [date, date], now))[0];

/**
 * Publish the shared activity and give it two Saturdays.
 *
 * Return :
 * The identifier of the activity (Promise<number>)
 */
async function openSaturdays(): Promise<number> {
  const id: number = (await getSessionActivity(pool))?.id ?? 0;
  await setActivityVisibility(pool, id, true);
  await addSession(pool, SATURDAY, "Avec les poussins", NOW);
  await addSession(pool, NEXT_SATURDAY, "", NOW);
  return id;
}

test("several families share a Saturday until its 20 seats are taken", async () => {
  const id: number = await openSaturdays();
  assert.equal((await createHold(pool, morning(), NOW)).priceCents, 11000);
  // The baby takes no seat
  assert.equal((await sessionOn(SATURDAY)).seatsLeft, 15);
  const attempts = await Promise.allSettled(
    Array.from({ length: 10 }, (_, index) => createHold(pool, morning({ holderToken: tokenOf(index) }), NOW)),
  );
  assert.equal(attempts.filter((attempt) => attempt.status === "fulfilled").length, 3);
  for (const attempt of attempts) if (attempt.status === "rejected") assert.equal(attempt.reason.code, "session_full");
  const full: Session = await sessionOn(SATURDAY);
  assert.deepEqual([full.seatsLeft, full.seatsTaken, full.families], [0, 20, 4]);
  assert.deepEqual(await getAvailableStarts(pool, id, SATURDAY, 120, NOW), []);
  // Expired holds give their seats back
  assert.equal((await sessionOn(SATURDAY, minutesLater(15))).seatsLeft, 20);
});

test("the shared activity is only offered on the chosen Saturdays, at 9:30", async () => {
  const id: number = await openSaturdays();
  assert.deepEqual(await getAvailability(pool, id, datesOfMonth("2027-01"), 120, NOW), { [SATURDAY]: [570], [NEXT_SATURDAY]: [570] });
  await assert.rejects(createHold(pool, morning({ date: "2027-01-30" }), NOW), { code: "session_full" });
  await assert.rejects(createHold(pool, morning({ startMinute: 600 }), NOW), { code: "session_full" });
  // 9:30 is 08:30 UTC, and bookings need 12 hours of notice
  const late = new Date("2027-01-15T20:30:01Z");
  await assert.rejects(createHold(pool, morning(), late), { code: "session_full" });
  const visible = (sessions: Session[], now: Date): string[] => toPublicSessions(sessions, 12, now).map((item) => item.date);
  const sessions: Session[] = await listSessions(pool, [SATURDAY, NEXT_SATURDAY], NOW);
  assert.deepEqual([visible(sessions, NOW), visible(sessions, late)], [[SATURDAY, NEXT_SATURDAY], [NEXT_SATURDAY]]);
  await addBlock(pool, SATURDAY, 660, 700, "Vétérinaire");
  assert.equal((await sessionOn(SATURDAY)).isSuspended, true);
  assert.deepEqual(visible(await listSessions(pool, [SATURDAY, SATURDAY], NOW), NOW), []);
  await assert.rejects(createHold(pool, morning(), NOW), { code: "session_full" });
});

test("other activities start at 13:30 on these Saturdays, even when nobody booked", async () => {
  await openSaturdays();
  assert.equal((await getAvailableStarts(pool, 1, SATURDAY, 60, NOW))[0], 810);
  assert.equal((await getAvailableStarts(pool, 1, FRIDAY, 60, NOW))[0], 600);
  await saveDelays(pool, { minNoticeHours: 12, moveNoticeHours: 4, bufferMinutes: 180, holdMinutes: 15 });
  try {
    // Even a long margin does not push the afternoon back
    await createHold(pool, morning(), NOW);
    assert.equal((await getAvailableStarts(pool, 1, SATURDAY, 60, NOW))[0], 810);
  } finally {
    await saveDelays(pool, { minNoticeHours: 12, moveNoticeHours: 4, bufferMinutes: 30, holdMinutes: 15 });
  }
  await assert.rejects(createHold(pool, request({ date: SATURDAY, startMinute: 660 }), NOW), { code: "slot_unavailable" });
  await assert.rejects(createByAdmin(pool, { ...MANUAL, date: SATURDAY, startMinute: 780, allowClose: true }, NOW), code("slot_unavailable"));
  await createByAdmin(pool, { ...MANUAL, date: SATURDAY, startMinute: 810 }, NOW);
});

test("a Saturday is refused over other reservations, and kept while families are registered", async () => {
  await assert.rejects(addSession(pool, FRIDAY, "", NOW), refused(/un vendredi/));
  await assert.rejects(addSession(pool, "2027-01-09", "", NOW), refused(/à venir/));
  const { publicId } = await confirmed({ date: SATURDAY, startMinute: 660 });
  await assert.rejects(addSession(pool, SATURDAY, "", NOW), refused(/11h00 Visite de la ferme \(Test\)/));
  await moveByAdmin(pool, publicId, SATURDAY, 810, false, NOW);
  await openSaturdays();
  await assert.rejects(addSession(pool, SATURDAY, "", NOW), refused(/déjà dans la liste/));
  await saveSessionNote(pool, SATURDAY, "Sans les poussins");
  assert.equal((await sessionOn(SATURDAY)).note, "Sans les poussins");

  const family = await confirmed(morning({ holderToken: OTHER_TOKEN }));
  await assert.rejects(removeSession(pool, SATURDAY, NOW), refused(/familles sont inscrites/));
  await cancelReservation(pool, family.publicId);
  await removeSession(pool, SATURDAY, NOW);
  assert.ok((await getAvailableStarts(pool, 1, SATURDAY, 60, NOW)).includes(600));
});

test("a family moves to another Saturday with enough seats", async () => {
  await openSaturdays();
  const { publicId, userId } = await confirmed(morning());
  for (let index = 0; index < 4; index += 1) {
    await createHold(pool, morning({ date: NEXT_SATURDAY, holderToken: tokenOf(index), party: { ...FAMILY, children: index < 3 ? 3 : 1 } }), NOW);
  }
  assert.equal((await sessionOn(NEXT_SATURDAY)).seatsLeft, 2);
  await assert.rejects(moveByCustomer(pool, publicId, userId, NEXT_SATURDAY, 570, NOW), { code: "slot_unavailable" });
  await releaseHold(pool, tokenOf(0));
  await moveByCustomer(pool, publicId, userId, NEXT_SATURDAY, 570, NOW);
  assert.equal((await sessionOn(SATURDAY)).families, 0);

  // A cancellation by the farm lets the family choose again
  await cancelPeriod(pool, { dateFrom: NEXT_SATURDAY, dateTo: NEXT_SATURDAY, startMinute: 0, endMinute: 1440 }, [publicId], "", NOW);
  assert.equal((await getReservation(pool, publicId))?.status, "to_reschedule");
  await moveByCustomer(pool, publicId, userId, SATURDAY, 570, NOW);
});

test("the admin exceeds the seats or the size of a family only on purpose", async () => {
  const activityId: number = await openSaturdays();
  // The times of the session replace the typed ones
  const family: ManualBooking = { ...MANUAL, activityId, date: SATURDAY, startMinute: NaN, party: { ...FAMILY, adults: 9 }, priceCents: null };
  await assert.rejects(createByAdmin(pool, family, NOW), code("family_too_large"));
  await assert.rejects(createByAdmin(pool, { ...family, priceCents: 30000 }, NOW), code("family_too_large"));
  await assert.rejects(createByAdmin(pool, { ...family, allowOverflow: true }, NOW), code("no_rate"));
  const id: string = await createByAdmin(pool, { ...family, priceCents: 30000, allowOverflow: true }, NOW);
  const reservation = await getReservation(pool, id);
  assert.deepEqual([reservation?.startMinute, reservation?.endMinute, reservation?.isSession], [570, 690, true]);

  const small: ManualBooking = { ...family, party: { ...FAMILY, children: 7 } };
  await assert.rejects(createByAdmin(pool, small, NOW), code("session_full"));
  await createByAdmin(pool, { ...small, allowOverflow: true }, NOW);
  assert.deepEqual([(await sessionOn(SATURDAY)).seatsLeft, (await sessionOn(SATURDAY)).seatsTaken], [0, 21]);
  await assert.rejects(moveByAdmin(pool, id, "2027-01-30", 570, true, NOW), code("no_session"));
  await moveByAdmin(pool, id, NEXT_SATURDAY, NaN, false, NOW);
  await assert.rejects(moveByAdmin(pool, id, SATURDAY, NaN, false, NOW), code("session_full"));
  await moveByAdmin(pool, id, SATURDAY, NaN, false, NOW, true);
  await assert.rejects(createByAdmin(pool, { ...MANUAL, startMinute: NaN }, NOW), code("invalid_request"));
});

test("a voucher pays a Saturday morning", async () => {
  const activityId: number = await openSaturdays();
  const child: Party = { ...FAMILY, babies: 0, children: 1 };
  const { voucher, code: voucherCode } = await voucherWith({ formula: { activityId, durationMinutes: 120, party: child } });
  assert.equal(voucher.valueCents, 4000);
  const { publicId } = await bookedWith(morning({ party: child, voucherCode }));
  assert.equal((await getReservation(pool, publicId))?.status, "confirmed");
});

test("the prices and limits of the families can be changed, the usual editor is refused", async () => {
  const id: number = await openSaturdays();
  const rate = (await getFamilyRate(pool, id)) as FamilyRate;
  assert.deepEqual(rate, {
    childCents: 4000, thirdChildCents: 3000, nextChildCents: 2000, adultCents: 4000, freeAdults: 2, maxPayers: 7, capacity: 20,
  });
  for (const change of [{ childCents: NaN }, { adultCents: 0 }, { nextChildCents: NaN }, { capacity: 8 }]) {
    await assert.rejects(saveFamilyRate(pool, id, { ...rate, ...change }), AdminError);
  }
  await assert.rejects(saveFamilyRate(pool, 1, rate), AdminError);
  await assert.rejects(saveRates(pool, id, false, [MILKING_RATE]), AdminError);
  await assert.rejects(deleteActivity(pool, id), AdminError);
  await saveFamilyRate(pool, id, { ...rate, childCents: 4500, capacity: 10 });
  try {
    assert.equal((await createHold(pool, morning(), NOW)).priceCents, 12000);
    assert.equal((await sessionOn(SATURDAY)).seatsLeft, 5);
  } finally {
    await saveFamilyRate(pool, id, rate);
  }
});

const SCHOOL: GroupDetails = {
  organisation: "École de Payerne", street: "Rue du Collège 1", postalCode: "1530", city: "Payerne", reference: "Classe Dupont", grades: "5H, 6H",
};
// A Thursday
const SCHOOL_DAY = "2027-01-28";
// Example of a valid account, which is not the farm's
const IBAN = "CH9300762011623852957";
const pupils = (children: number, adults: number = 3): Party => ({ babies: 0, children, juniors: 0, teens: 0, adults });

/**
 * Prepare the school activities as the farm does: account, hours and published pages.
 *
 * Return :
 * The identifiers of both activities (Promise<{ school: number; childcare: number }>)
 */
async function openSchools(): Promise<{ school: number; childcare: number }> {
  await saveInvoiceAccount(pool, { iban: IBAN, creditor: "Alexandra Läderach" });
  const [rows] = await pool.query<RowDataPacket[]>("SELECT id FROM activities WHERE audience <> 'public' ORDER BY audience");
  const [school, childcare]: number[] = rows.map((row) => row.id);
  await saveWeek(pool, school, weekOf({ 2: [540, 1020], 3: [540, 1020], 4: [540, 1020], 5: [540, 1020] }));
  await saveWeek(pool, childcare, weekOf({ 2: [540, 1110], 3: [540, 1110], 4: [540, 1110], 5: [540, 1110], 6: [540, 1110] }));
  for (const id of [school, childcare]) await setActivityVisibility(pool, id, true);
  return { school, childcare };
}

/**
 * Build the request of a class for half a day, with valid programme choices.
 *
 * Args :
 * changes (Partial<HoldRequest>): differences from the default request.
 * optionCount (number): number of programme choices.
 *
 * Return :
 * The request (Promise<HoldRequest>)
 */
async function schoolRequest(changes: Partial<HoldRequest> = {}, optionCount: number = 2): Promise<HoldRequest> {
  const slug: string = changes.slug ?? "excursion-scolaire";
  const optionIds: number[] = (await getActivity(pool, slug))!.options.slice(0, optionCount).map((option) => option.id);
  return request({ slug, date: SCHOOL_DAY, startMinute: 540, durationMinutes: 180, party: pupils(22), optionIds, ...changes });
}

/**
 * Hold a slot for a school whose email is verified.
 *
 * Args :
 * changes (Partial<HoldRequest>): differences from the default request.
 *
 * Return :
 * The public identifier of the reservation (Promise<string>)
 */
async function verifiedSchool(changes: Partial<HoldRequest> = {}): Promise<string> {
  const { publicId } = await createHold(pool, await schoolRequest(changes), NOW);
  const email = "ecole@example.com";
  await saveContact(pool, publicId, TOKEN, { name: "Test", email, phone: "0791234567", comment: "" }, false, NOW, SCHOOL);
  await attachCustomer(pool, publicId, TOKEN, email, NOW);
  return publicId;
}

/**
 * Read the invoice of a reservation.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 *
 * Return :
 * The latest invoice (Promise<Invoice>)
 */
async function invoiceOf(publicId: string): Promise<Invoice> {
  const invoice: Invoice | null = await getInvoice(pool, (await getReservation(pool, publicId))!.id);
  assert.ok(invoice);
  return invoice;
}

test("the prices of schools and childcare groups match the agreed ones", async () => {
  const { school, childcare } = await openSchools();
  const price = async (id: number, minutes: number, party: Party): Promise<number | undefined> =>
    getQuotes(await getRates(pool, id), party).find((quote) => quote.durationMinutes === minutes)?.priceCents;
  assert.equal(await price(school, 120, pupils(12)), 30000);
  assert.equal(await price(school, 180, pupils(22)), 33000);
  assert.equal(await price(school, 240, pupils(22, 8)), 55000);
  assert.equal(await price(school, 300, pupils(20)), 50000);
  assert.equal(await price(school, 120, pupils(31)), undefined);
  assert.equal(await price(childcare, 90, pupils(8)), 12000);
  assert.equal(await price(childcare, 120, pupils(20)), 24000);
  assert.equal(await price(childcare, 180, pupils(15, 5)), 24000);
});

test("school pages need an account, and only a usual Swiss IBAN is accepted", async () => {
  await pool.query("UPDATE settings SET invoice_iban = NULL");
  const [[row]] = await pool.query<RowDataPacket[]>("SELECT id FROM activities WHERE audience = 'school'");
  await setActivityVisibility(pool, row.id, false);
  await assert.rejects(setActivityVisibility(pool, row.id, true), refused(/IBAN/));
  // Wrong checksum, QR-IBAN and foreign account
  for (const iban of ["CH9300762011623852958", "CH4431999123000889012", "DE89370400440532013000", ""]) {
    assert.equal(isUsableIban(iban), false);
    await assert.rejects(saveInvoiceAccount(pool, { iban, creditor: "Test" }), AdminError);
  }
  await saveInvoiceAccount(pool, { iban: "ch93 0076 2011 6238 5295 7", creditor: "Test" });
  await setActivityVisibility(pool, row.id, true);
  await assert.rejects(deleteActivity(pool, row.id), AdminError);
});

test("a school books within its own rules", async () => {
  const { school } = await openSchools();
  const refusal = async (changes: Partial<HoldRequest>, optionCount?: number): Promise<string> => {
    try {
      await createHold(pool, await schoolRequest(changes, optionCount), NOW);
      return "";
    } catch (error) {
      return (error as { code: string }).code;
    }
  };
  assert.equal(await refusal({ party: pupils(31) }), "invalid_request");
  assert.equal(await refusal({ party: pupils(22, 0) }), "invalid_request");
  assert.equal(await refusal({ party: { ...pupils(10), juniors: 5 } }), "invalid_request");
  assert.equal(await refusal({}, 3), "invalid_request");
  assert.equal(await refusal({}, 0), "invalid_request");
  assert.equal(await refusal({ durationMinutes: 240 }, 4), "");
  assert.equal(await refusal({ voucherCode: "ABCD-EFGH" }), "voucher_unusable");
  // One adult for 8 children
  const childcare = { slug: "garderie", durationMinutes: 120 };
  assert.equal(await refusal({ ...childcare, party: pupils(17, 2) }), "invalid_request");
  assert.equal(await refusal({ ...childcare, party: pupils(16, 2) }), "");

  // 7 days of notice: Monday 11 at 10:00 allows Tuesday 19, not the Friday before
  assert.equal(await refusal({ date: FRIDAY }), "slot_unavailable");
  assert.ok((await getAvailableStarts(pool, school, "2027-01-19", 180, NOW)).includes(540));
  assert.deepEqual(await getAvailableStarts(pool, school, SATURDAY, 180, NOW), []);
  assert.ok((await getAvailableStarts(pool, 1, FRIDAY, 60, NOW)).length > 0);
});

test("the details of a school are cleaned and checked", () => {
  const typed = { ...SCHOOL, organisation: "  École   de Payerne ", grades: ["6H", "12H", "5H"] };
  assert.deepEqual(normaliseGroup(typed), SCHOOL);
  assert.deepEqual(validateGroup(SCHOOL, "school"), {});
  assert.deepEqual(Object.keys(validateGroup(EMPTY_GROUP, "school")).sort(), ["city", "grades", "organisation", "postalCode", "street"]);
  assert.deepEqual(validateGroup({ ...SCHOOL, grades: "" }, "childcare"), {});
  assert.ok(validateGroup({ ...SCHOOL, postalCode: "75001" }, "school").postalCode);
});

test("a school is confirmed without payment and gets one invoice by email", async () => {
  process.env.MAIL_FROM = "ferme@example.com";
  process.env.APP_URL = "https://reservation.example.com";
  await openSchools();
  const publicId: string = await verifiedSchool();
  // The online payment is closed for these activities
  await assert.rejects(lockForPayment(pool, publicId, TOKEN, NOW), { code: "hold_expired" });
  const mails: Mail[] = [];
  const send = async (mail: Mail): Promise<void> => void mails.push(mail);
  await confirmGroup(pool, publicId, TOKEN, send, NOW);
  await assert.rejects(confirmGroup(pool, publicId, TOKEN, send, NOW), { code: "hold_expired" });

  const invoice: Invoice = await invoiceOf(publicId);
  assert.equal(invoice.number, "2027-0001");
  assert.equal(invoice.amountCents, 33000);
  assert.equal(invoice.dueOn, "2027-02-27");
  assert.deepEqual(invoice.debtor, SCHOOL);
  const reservation = (await getReservation(pool, publicId))!;
  assert.equal(reservation.status, "confirmed");
  assert.equal((await getPayment(pool, reservation.id))?.status, "open");
  assert.equal(mails.length, 2);
  const mail: Mail = mails.find((item) => item.to === "ecole@example.com")!;
  assert.deepEqual(mail.attachments?.map((file) => file.filename), ["reservation.ics", "facture-2027-0001.pdf"]);
  assert.match(mail.text, /22 élèves, 3 accompagnants/);
  await assert.rejects(moveByCustomer(pool, publicId, reservation.userId!, "2027-01-29", 540, NOW), { code: "move_not_allowed" });

  // The recurring task has nothing left to send
  await processPendingPayments(pool, {} as PaymentProvider, send, NOW);
  assert.equal(mails.length, 2);
});

test("the recurring task sends the confirmation of a school that failed", async () => {
  process.env.MAIL_FROM = "ferme@example.com";
  await openSchools();
  const publicId: string = await verifiedSchool();
  await confirmGroup(pool, publicId, TOKEN, async () => { throw new Error("down"); }, NOW);
  const mails: Mail[] = [];
  await processPendingPayments(pool, {} as PaymentProvider, async (mail) => void mails.push(mail), NOW);
  assert.equal(mails.length, 2);
});

test("a customer has 5 unpaid groups at most", async () => {
  await openSchools();
  const dates: string[] = ["2027-02-02", "2027-02-03", "2027-02-04", "2027-02-05", "2027-02-09"];
  const publicIds: string[] = [];
  for (const date of dates) {
    const publicId: string = await verifiedSchool({ date });
    await confirmWithInvoice(pool, publicId, TOKEN, NOW);
    publicIds.push(publicId);
  }
  assert.deepEqual((await Promise.all(publicIds.map(invoiceOf))).map((invoice) => invoice.number),
    ["2027-0001", "2027-0002", "2027-0003", "2027-0004", "2027-0005"]);
  const sixth: string = await verifiedSchool({ date: "2027-02-10" });
  await assert.rejects(confirmWithInvoice(pool, sixth, TOKEN, NOW), { code: "too_many_unpaid" });
  const payment: Payment = (await getPayment(pool, (await getReservation(pool, publicIds[0]))!.id))!;
  await markPaidOnSite(pool, payment.id);
  await confirmWithInvoice(pool, sixth, TOKEN, NOW);
});

test("simultaneous invoices never share a number", async () => {
  const { school } = await openSchools();
  const contact = { name: "Test", email: "", phone: "0791234567", comment: "" };
  const dates: string[] = ["2027-02-02", "2027-02-03", "2027-02-04", "2027-02-05", "2027-02-09", "2027-02-10"];
  const publicIds: string[] = await Promise.all(dates.map((date) => createByAdmin(pool, {
    activityId: school, date, startMinute: 540, durationMinutes: 120, party: pupils(10), contact, group: SCHOOL,
    priceCents: null, isPaid: false, allowClose: false,
  }, NOW)));
  const numbers: string[] = (await Promise.all(publicIds.map(invoiceOf))).map((invoice) => invoice.number);
  assert.deepEqual(numbers.sort(), dates.map((_, index) => `2027-000${index + 1}`));
});

test("the farm corrects a group, and the new invoice replaces the first one", async () => {
  const { school } = await openSchools();
  const publicId: string = await verifiedSchool();
  await confirmWithInvoice(pool, publicId, TOKEN, NOW);
  const correction = { children: 25, adults: 4, basePriceCents: null, lines: [{ label: "Dégustation de laits", amountCents: 5800 }] };
  await correctGroup(pool, publicId, correction, NOW);
  let invoice: Invoice = await invoiceOf(publicId);
  assert.deepEqual([invoice.number, invoice.replacesNumber, invoice.amountCents], ["2027-0002", "2027-0001", 43300]);
  const { id, priceCents, party } = (await getReservation(pool, publicId))!;
  assert.deepEqual([priceCents, party.children, party.adults], [43300, 25, 4]);
  assert.equal((await getPayment(pool, id))?.amountCents, 43300);

  // The agreed price survives a new rate while the number of children stays the same
  await pool.query("UPDATE rates SET base_cents = base_cents * 2 WHERE activity_id = ?", [school]);
  await correctGroup(pool, publicId, { ...correction, adults: 2, lines: [{ label: "Offre PER", amountCents: -25000 }] }, NOW);
  await pool.query("UPDATE rates SET base_cents = base_cents / 2 WHERE activity_id = ?", [school]);
  invoice = await invoiceOf(publicId);
  assert.equal(invoice.amountCents, 12500);
  assert.deepEqual(invoice.lines.map((line) => line.amountCents), [37500, -25000]);

  await assert.rejects(correctGroup(pool, publicId, { ...correction, lines: [{ label: "Trop", amountCents: -90000 }] }, NOW), AdminError);
  await assert.rejects(correctGroup(pool, publicId, { ...correction, children: 40 }, NOW), { code: "no_rate" });
  await correctGroup(pool, publicId, { ...correction, children: 40, basePriceCents: 60000, lines: [] }, NOW);
  await markPaidOnSite(pool, (await getPayment(pool, id))!.id);
  await assert.rejects(correctGroup(pool, publicId, correction, NOW), refused(/déjà payée/));
  // A refused correction leaves everything as it was
  assert.equal((await getReservation(pool, publicId))?.priceCents, 60000);
});

test("the invoice follows a move and a cancellation by the farm", async () => {
  await openSchools();
  const publicId: string = await verifiedSchool();
  await confirmWithInvoice(pool, publicId, TOKEN, NOW);
  await moveByAdmin(pool, publicId, "2027-02-04", 540, false, NOW);
  let invoice: Invoice = await invoiceOf(publicId);
  assert.deepEqual([invoice.number, invoice.dueOn, invoice.visitDate], ["2027-0002", "2027-03-06", "2027-02-04"]);
  const { id } = (await getReservation(pool, publicId))!;

  assert.equal(await cancelReservation(pool, publicId, false, true), true);
  assert.deepEqual([(await invoiceOf(publicId)).status, (await getPayment(pool, id))?.status], ["issued", "open"]);
  await pool.query("UPDATE reservations SET status = 'confirmed' WHERE id = ?", [id]);
  await cancelReservation(pool, publicId);
  invoice = await invoiceOf(publicId);
  assert.deepEqual([invoice.status, (await getPayment(pool, id))?.status], ["cancelled", "canceled"]);
});

test("an overdue invoice alerts the farm, then reminds the customer once", async () => {
  process.env.MAIL_FROM = "ferme@example.com";
  process.env.APP_URL = "https://reservation.example.com";
  await openSchools();
  const publicId: string = await verifiedSchool();
  await confirmWithInvoice(pool, publicId, TOKEN, NOW);
  const mails: string[] = [];
  const run = async (date: string): Promise<void> => {
    await sendInvoiceReminders(pool, async (mail) => void mails.push(mail.to), new Date(`${date}T10:00:00Z`));
  };
  // Payable until 27 February
  await run("2027-02-27");
  assert.deepEqual(mails, []);
  assert.equal((await listReservations(pool, "todo", "", new Date("2027-02-27T10:00:00Z"))).total, 0);
  await Promise.all([run("2027-02-28"), run("2027-02-28")]);
  assert.deepEqual(mails, ["ferme@example.com"]);
  assert.equal((await listReservations(pool, "todo", "", new Date("2027-02-28T10:00:00Z"))).total, 1);
  await pool.query("UPDATE invoices SET farm_alerted_at = '2027-02-28 10:00:00'");
  await run("2027-03-10");
  await run("2027-03-20");
  assert.deepEqual(mails, ["ferme@example.com", "ecole@example.com"]);
});

test("a paid, cancelled or postponed visit gets no reminder", async () => {
  process.env.MAIL_FROM = "ferme@example.com";
  await openSchools();
  const publicId: string = await verifiedSchool();
  await confirmWithInvoice(pool, publicId, TOKEN, NOW);
  const { id } = (await getReservation(pool, publicId))!;
  const late = new Date("2027-06-01T10:00:00Z");
  const count = async (): Promise<number> => (await sendInvoiceReminders(pool, async () => {}, late)).sent;
  await postponeByFarm(pool, publicId, NOW);
  assert.equal(await count(), 0);
  await pool.query("UPDATE reservations SET status = 'confirmed' WHERE id = ?", [id]);
  await markPaidOnSite(pool, (await getPayment(pool, id))!.id);
  assert.equal(await count(), 0);
});

test("vouchers cannot be bought for a school, and the panel asks for its details", async () => {
  const { school } = await openSchools();
  await assert.rejects(createDraft(pool, {
    slug: "excursion-scolaire", durationMinutes: 120, party: pupils(20), recipientMessage: "", holderToken: TOKEN,
  }, NOW), { code: "activity_not_found" });
  await assert.rejects(createByAdmin(pool, {
    activityId: school, date: SCHOOL_DAY, startMinute: 540, durationMinutes: 120, party: pupils(20),
    contact: { name: "Test", email: "", phone: "0791234567", comment: "" }, priceCents: null, isPaid: false, allowClose: false,
  }, NOW), AdminError);
});

test("the invoice is a PDF of one page with a valid reference", async () => {
  // ISO 11649: the digits followed by "RF" (27 and 15) and the checksum give 1 modulo 97
  const reference: string = getPaymentReference("2027-0001");
  const digits: string = `${reference.slice(4)}2715${reference.slice(2, 4)}`;
  assert.equal(Number(BigInt(digits) % BigInt(97)), 1);
  const lines = Array.from({ length: 11 }, (_, index) => ({ label: `Ligne ${index} ${"très longue ".repeat(12)}`, amountCents: 1000 }));
  const invoice: Invoice = {
    id: 1, number: "2027-0001", status: "issued", replacesNumber: "2027-0000", amountCents: 11000, issuedOn: "2027-01-11", dueOn: "2027-02-27",
    iban: IBAN, creditor: "Alexandra Läderach", debtor: SCHOOL, visitDate: SCHOOL_DAY, lines,
  };
  for (const status of ["issued", "cancelled"] as const) {
    const pdf: Buffer = await buildInvoicePdf({ ...invoice, status });
    assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
    assert.equal(pdf.toString("latin1").match(/\/Type \/Page\b/g)?.length, 1);
  }
});

/**
 * Confirm a day at the farm for a class that asks for the support.
 *
 * Args :
 * children (number): pupils of the class.
 * changes (Partial<HoldRequest>): differences from the default request.
 *
 * Return :
 * The public identifier of the reservation, and the emails sent ({ publicId: string; mails: Mail[] })
 */
async function askSupport(children: number, changes: Partial<HoldRequest> = {}): Promise<{ publicId: string; mails: Mail[] }> {
  process.env.MAIL_FROM = "ferme@example.com";
  process.env.APP_URL = "https://reservation.example.com";
  await openSchools();
  const wanted: HoldRequest = await schoolRequest({ durationMinutes: 300, party: pupils(children), ...changes });
  const { publicId } = await createHold(pool, wanted, NOW);
  const contact = { name: "Camille Exemple", email: "ecole@example.com", phone: "0791234567", comment: "" };
  await saveContact(pool, publicId, TOKEN, contact, false, NOW, SCHOOL, true);
  await attachCustomer(pool, publicId, TOKEN, contact.email, NOW);
  const mails: Mail[] = [];
  await confirmGroup(pool, publicId, TOKEN, async (mail) => void mails.push(mail), NOW);
  return { publicId, mails };
}

/**
 * Read the support of a reservation.
 *
 * Args :
 * publicId (string): public identifier of the reservation.
 *
 * Return :
 * The support (Promise<Support>)
 */
async function supportOf(publicId: string): Promise<Support> {
  const support: Support | null = await getSupport(pool, (await getReservation(pool, publicId))!.id);
  assert.ok(support);
  return support;
}

const kindsOf = async (publicId: string): Promise<string[]> =>
  (await listDocuments(pool, (await getReservation(pool, publicId))!.id)).map((item) => `${item.kind}${item.isReplaced ? " replaced" : ""}`);

test("a class that asks for the support waits for the farm before its invoice", async () => {
  const { publicId, mails } = await askSupport(14);
  const reservation = (await getReservation(pool, publicId))!;
  assert.deepEqual(reservation.support, { status: "requested", classCents: 20000, cantonCents: 30000, fullPriceCents: 50000 });
  assert.equal(await getInvoice(pool, reservation.id), null);
  assert.equal((await getPayment(pool, reservation.id))?.status, "open");
  const [farm, school] = ["ferme@example.com", "ecole@example.com"].map((to) => mails.find((mail) => mail.to === to)!);
  assert.match(farm.subject, /soutien demandé/);
  assert.match(farm.text, new RegExp(`/admin/reservations/${publicId}`));
  assert.match(school.text, /La ferme examine votre demande/);
  assert.doesNotMatch(school.text, /déjà payée/);
  assert.deepEqual(school.attachments?.map((file) => file.filename), ["reservation.ics"]);

  const todo = await listReservations(pool, "todo", "", NOW);
  assert.deepEqual(todo.lines.map((line) => [line.publicId, line.isSupportPending]), [[publicId, true]]);
  await assert.rejects(correctGroup(pool, publicId, { children: 15, adults: 3, basePriceCents: null, lines: [] }, NOW), refused(/soutien/));
  // The programme starts with the welcome, then the chosen activities
  const { texts } = await supportOf(publicId);
  assert.match(texts.programme, /^Accueil.*\nAnimaux de la ferme\nPoneys, chevaux et âne$/);
});

test("accepting the support issues the reduced invoice, refusing it the full one", async () => {
  const { publicId } = await askSupport(25);
  const amounts = async (): Promise<number[]> => {
    const { id, priceCents } = (await getReservation(pool, publicId))!;
    return [priceCents, (await getPayment(pool, id))!.amountCents, (await invoiceOf(publicId)).amountCents];
  };
  await decideSupport(pool, publicId, true, NOW);
  assert.deepEqual(await amounts(), [25000, 25000, 25000]);
  await assert.rejects(decideSupport(pool, publicId, true, NOW), refused(/déjà enregistrée/));
  // The farm changes its mind: 25 pupils at the usual price
  await decideSupport(pool, publicId, false, NOW);
  assert.deepEqual(await amounts(), [62500, 62500, 62500]);
  assert.equal((await invoiceOf(publicId)).replacesNumber, "2027-0001");
  await decideSupport(pool, publicId, true, NOW);
  await markPaidOnSite(pool, (await getPayment(pool, (await getReservation(pool, publicId))!.id))!.id);
  await assert.rejects(decideSupport(pool, publicId, false, NOW), refused(/déjà payée/));
});

test("the preparation sheet leaves once, and again after a failure", async () => {
  const { publicId } = await askSupport(14);
  await decideSupport(pool, publicId, true, NOW);
  assert.deepEqual(await sendSchoolSheets(pool, async () => { throw new Error("down"); }, NOW), { sent: 0, failed: 1 });
  // A sheet that did not leave is not kept
  assert.deepEqual(await kindsOf(publicId), []);
  const mails: Mail[] = [];
  const send = async (mail: Mail): Promise<void> => void mails.push(mail);
  await Promise.all([sendSchoolSheets(pool, send, NOW), sendSchoolSheets(pool, send, NOW)]);
  assert.equal(mails.length, 1);
  assert.deepEqual(mails[0].attachments?.map((file) => file.filename), ["reservation.ics", "facture-2027-0001.pdf", `preparation-${SCHOOL_DAY}.pdf`]);
  assert.deepEqual(await kindsOf(publicId), ["preparation"]);
  // The copy is the file that was sent
  const [{ id }]: SchoolDocument[] = await listDocuments(pool, (await getReservation(pool, publicId))!.id);
  assert.deepEqual((await getDocument(pool, publicId, id))?.data, mails[0].attachments![2].content);
  assert.equal(await getDocument(pool, "00000000-0000-0000-0000-000000000000", id), null);
});

test("the statement leaves the day after the visit at 8:00", async () => {
  // The clock changes on Sunday 28 March 2027, but a visit on Friday 26 leaves on Saturday, still in winter time
  for (const [date, before, after] of [
    [SCHOOL_DAY, "2027-01-29T06:59:59Z", "2027-01-29T07:00:00Z"],
    ["2027-03-26", "2027-03-27T06:59:59Z", "2027-03-27T07:00:00Z"],
    ["2027-03-30", "2027-03-31T05:59:59Z", "2027-03-31T06:00:00Z"],
  ]) {
    const { publicId } = await askSupport(14, { date });
    await decideSupport(pool, publicId, true, NOW);
    const mails: Mail[] = [];
    const run = (at: string) => sendSchoolSheets(pool, async (mail) => void mails.push(mail), new Date(at));
    await sendSchoolSheets(pool, async () => {}, NOW);
    await run(before);
    assert.equal(mails.length, 0, date);
    await Promise.all([run(after), run(after)]);
    await run(after);
    assert.deepEqual(mails.map((mail) => mail.attachments?.map((file) => file.filename)), [[`decompte-${date}.pdf`]]);
    assert.deepEqual(await kindsOf(publicId), ["statement", "preparation"]);
  }
});

test("only a confirmed visit with an accepted support gets a statement", async () => {
  const late = new Date("2027-02-10T10:00:00Z");
  const count = async (): Promise<number> => {
    let sheets: number = 0;
    await sendSchoolSheets(pool, async (mail) => { if (/Décompte/.test(mail.subject)) sheets += 1; }, late);
    return sheets;
  };
  const { publicId } = await askSupport(14);
  assert.equal(await count(), 0);
  await decideSupport(pool, publicId, false, NOW);
  assert.equal(await count(), 0);
  await decideSupport(pool, publicId, true, NOW);
  await postponeByFarm(pool, publicId, NOW);
  assert.equal(await count(), 0);
  await moveByAdmin(pool, publicId, "2027-02-04", 540, false, NOW);
  assert.equal(await count(), 1);
  // A visit that takes place again needs a new statement
  await moveByAdmin(pool, publicId, "2027-02-11", 540, false, late);
  assert.equal((await supportOf(publicId)).isStatementSent, false);
  await cancelReservation(pool, publicId);
  await pool.query("UPDATE reservations SET date = '2027-02-04'");
  assert.equal(await count(), 0);
});

test("the farm is reminded once of a request without an answer", async () => {
  await askSupport(14);
  const mails: string[] = [];
  const run = (days: number) => sendSchoolSheets(pool, async (mail) => void mails.push(mail.to), new Date(NOW.getTime() + days * 86_400_000));
  await run(2.9);
  assert.deepEqual(mails, []);
  await Promise.all([run(3), run(3)]);
  await run(10);
  assert.deepEqual(mails, ["ferme@example.com"]);
});

test("a correction keeps the price of the support", async () => {
  const { publicId } = await askSupport(14);
  await decideSupport(pool, publicId, true, NOW);
  await correctGroup(pool, publicId, { children: 25, adults: 3, basePriceCents: null, lines: [{ label: "Collation", amountCents: 5000 }] }, NOW);
  assert.equal((await invoiceOf(publicId)).amountCents, 30000);
  const { classCents, fullPriceCents, cantonCents } = await supportOf(publicId);
  assert.deepEqual([classCents, fullPriceCents, cantonCents], [25000, 62500, 30000]);
  // The snack stays when the support is withdrawn
  await decideSupport(pool, publicId, false, NOW);
  assert.equal((await invoiceOf(publicId)).amountCents, 67500);
});

test("a change corrects the last sheet of the visit", async () => {
  const { publicId } = await askSupport(14);
  const outdated = async (at: string): Promise<string | null> =>
    findOutdatedSheet(await supportOf(publicId), (await getReservation(pool, publicId))!, new Date(at));
  assert.equal(await outdated("2027-01-20T10:00:00Z"), null);
  await decideSupport(pool, publicId, true, NOW);
  assert.equal(await outdated("2027-01-28T17:00:00Z"), "preparation");
  // The statement of 8:00 will already be right
  assert.equal(await outdated("2027-01-29T06:00:00Z"), null);
  await sendSchoolSheets(pool, async () => {}, new Date("2027-01-29T07:00:00Z"));
  assert.equal(await outdated("2027-01-29T10:00:00Z"), "statement");
  await sendStatement(pool, (await getReservation(pool, publicId))!, async () => {}, new Date("2027-01-29T10:00:00Z"));
  assert.deepEqual(await kindsOf(publicId), ["statement", "statement replaced"]);
});

test("a request without an answer counts as unpaid, and its cancellation closes the payment", async () => {
  const dates: string[] = ["2027-02-02", "2027-02-03", "2027-02-04", "2027-02-05", "2027-02-09"];
  const publicIds: string[] = [];
  for (const date of dates) publicIds.push((await askSupport(14, { date })).publicId);
  await assert.rejects(askSupport(14, { date: "2027-02-10" }), { code: "too_many_unpaid" });
  const { id } = (await getReservation(pool, publicIds[0]))!;
  await cancelReservation(pool, publicIds[0]);
  assert.equal((await getPayment(pool, id))?.status, "canceled");
  await assert.rejects(decideSupport(pool, publicIds[0], true, NOW), { code: "move_not_allowed" });
  await askSupport(14, { date: "2027-02-10" });
});

test("the confirmation of a request that failed is sent again", async () => {
  const { publicId } = await askSupport(14);
  await pool.query("UPDATE reservations SET confirmation_sent_at = NULL, farm_notified_at = NULL WHERE public_id = ?", [publicId]);
  const mails: Mail[] = [];
  await processPendingPayments(pool, {} as PaymentProvider, async (mail) => void mails.push(mail), NOW);
  assert.equal(mails.length, 2);
});

test("the support is only offered to schools, for the lengths with an amount", async () => {
  // Half a day has no amount for the canton yet
  const half = await askSupport(14, { durationMinutes: 180 });
  assert.equal((await getReservation(pool, half.publicId))?.support, null);
  assert.equal((await invoiceOf(half.publicId)).amountCents, 30000);
  const childcare = await askSupport(14, { slug: "garderie", durationMinutes: 120, date: "2027-02-03" });
  assert.equal((await getReservation(pool, childcare.publicId))?.support, null);

  const rates = await getSupportRates(pool);
  const texts = await getSheetDefaults(pool);
  await assert.rejects(saveSupportSettings(pool, { ...rates, half: { pupilCents: 500, cantonCents: NaN } }, texts), AdminError);
  await saveSupportSettings(pool, { ...rates, half: { pupilCents: 500, cantonCents: 20000 } }, texts);
  try {
    const { publicId } = await askSupport(14, { durationMinutes: 180, date: "2027-02-04" });
    const { classCents, cantonCents } = await supportOf(publicId);
    assert.deepEqual([classCents, cantonCents], [10000, 20000]);
  } finally {
    await saveSupportSettings(pool, rates, texts);
  }
});

test("a visit typed by the farm is accepted at once, and can be printed without an address", async () => {
  const { school, childcare } = await openSchools();
  const booking: ManualBooking = {
    activityId: school, date: SCHOOL_DAY, startMinute: 540, durationMinutes: 300, party: pupils(14), group: SCHOOL,
    contact: { name: "Test", email: "", phone: "0791234567", comment: "" }, priceCents: null, isPaid: false, allowClose: false, hasSupport: true,
  };
  await assert.rejects(createByAdmin(pool, { ...booking, durationMinutes: 180 }, NOW), refused(/part du canton/));
  await assert.rejects(createByAdmin(pool, { ...booking, activityId: childcare, durationMinutes: 120 }, NOW), refused(/que les excursions scolaires/));
  const publicId: string = await createByAdmin(pool, booking, NOW);
  assert.equal((await invoiceOf(publicId)).amountCents, 20000);
  assert.equal((await supportOf(publicId)).status, "accepted");
  assert.equal((await supportOf(publicId)).texts.programme, (await getSheetDefaults(pool)).welcome);
  const detailed: string = await createByAdmin(pool, { ...booking, date: "2027-02-04", programme: "Accueil\nAlpagas" }, NOW);
  assert.equal((await supportOf(detailed)).texts.programme, "Accueil\nAlpagas");
  await cancelReservation(pool, detailed);
  let count: number = 0;
  await sendSchoolSheets(pool, async () => { count += 1; }, NOW);
  assert.equal(count, 0);
  assert.deepEqual(await kindsOf(publicId), ["preparation"]);
});

test("texts, signed sheets and old documents follow their rules", async () => {
  const { publicId } = await askSupport(14);
  const file = { mime: "application/pdf", data: Buffer.from("%PDF-signed") };
  await assert.rejects(addSignedDocument(pool, publicId, file, NOW), AdminError);
  await decideSupport(pool, publicId, true, NOW);
  const { texts } = await supportOf(publicId);
  await saveVisitTexts(pool, publicId, { ...texts, theme: "Les oiseaux" });
  assert.equal((await supportOf(publicId)).texts.theme, "Les oiseaux");

  await sendSchoolSheets(pool, async () => {}, NOW);
  await addSignedDocument(pool, publicId, file, NOW);
  const { id } = (await getReservation(pool, publicId))!;
  const [signed, sent]: SchoolDocument[] = await listDocuments(pool, id);
  // A sheet sent by the site can never be deleted by hand
  await assert.rejects(removeSignedDocument(pool, publicId, sent.id), AdminError);
  await removeSignedDocument(pool, publicId, signed.id);
  assert.deepEqual(await kindsOf(publicId), ["preparation"]);

  assert.equal((await deleteExpiredData(pool, new Date("2037-01-28T10:00:00Z"))).documents, 0);
  assert.equal((await deleteExpiredData(pool, new Date("2037-01-29T10:00:00Z"))).documents, 1);
});

test("a ride needs one adult per child, except the one held by the farm", async () => {
  const ride = (children: number, adults: number): Promise<unknown> =>
    createHold(pool, request({ slug: "balade", party: { babies: 0, children, juniors: 1, teens: 0, adults } }), NOW);
  await ride(0, 0);
  await assert.rejects(ride(1, 0), { code: "adults_missing" });
  await ride(1, 1);
  await assert.rejects(ride(3, 2), { code: "adults_missing" });
  await ride(3, 3);
  const party: Party = { ...PARTY, children: 4, adults: 2 };
  await assert.rejects(createDraft(pool, {
    slug: "balade", durationMinutes: 60, party, recipientMessage: "", holderToken: TOKEN,
  }, NOW), { code: "adults_missing" });

  // The farm changes the rule: 2 children per adult, and it holds 2 itself
  const before = (await getEditableActivity(pool, 3))!;
  assert.match(before.groupNote, /3 chevaux et 3 poneys/);
  await saveAdultRule(pool, 3, { childrenPerAdult: 2, guidedChildren: 2 }, "");
  await ride(3, 1);
  await saveAdultRule(pool, 3, { childrenPerAdult: null, guidedChildren: 0 }, "");
  await ride(3, 0);
  assert.equal((await getActivity(pool, "balade"))?.groupNote, null);
  await saveAdultRule(pool, 3, before.adultRule, before.groupNote);
  // The other activities ask for no adult
  await createHold(pool, request({ party: { ...PARTY, adults: 0 } }), NOW);
});

const VISIT_DAY = new Date("2027-01-15T08:30:00Z");
const getArrival = async (publicId: string): Promise<Date | null> => (await getReservation(pool, publicId))?.arrivedAt ?? null;

test("a ticket is accepted once, even when two phones scan it together", async () => {
  const { publicId } = await confirmed();
  const scans: ScanResult[] = await Promise.all([1, 2, 3].map(() => scanTicket(pool, getTicketUrl(publicId), false, VISIT_DAY)));
  assert.deepEqual(scans.map((scan) => scan.status).sort(), ["accepted", "already_used", "already_used"]);
  assert.deepEqual(await getArrival(publicId), VISIT_DAY);
  const later: ScanResult = await scanTicket(pool, getTicketUrl(publicId), true, new Date("2027-01-15T12:00:00Z"));
  assert.ok(later.status === "already_used");
  assert.match(later.message, /15 janvier 2027 à 9h30/);
  assert.equal(later.ticket.people, 4);

  assert.equal(await cancelArrival(pool, publicId), true);
  assert.equal(await cancelArrival(pool, publicId), false);
  assert.equal((await scanTicket(pool, getTicketUrl(publicId), false, VISIT_DAY)).status, "accepted");
});

test("a ticket for another day waits for the farm's decision", async () => {
  const { publicId } = await confirmed();
  assert.equal((await scanTicket(pool, getTicketUrl(publicId), false, NOW)).status, "other_day");
  assert.equal(await getArrival(publicId), null);
  assert.equal((await scanTicket(pool, getTicketUrl(publicId), true, NOW)).status, "accepted");
});

test("cancelled, unpaid, school and unknown tickets never record an arrival", async () => {
  const { publicId } = await confirmed();
  await cancelReservation(pool, publicId);
  assert.equal((await recordArrival(pool, publicId, true, VISIT_DAY)).status, "refused");
  const unpaid = await verified({ holderToken: "b".repeat(64) });
  assert.equal((await recordArrival(pool, unpaid.publicId, true, VISIT_DAY)).status, "refused");
  const school = await confirmed({ holderToken: "c".repeat(64), startMinute: 900 });
  await pool.query("UPDATE reservations SET activity_id = (SELECT id FROM activities WHERE audience = 'school' LIMIT 1) WHERE public_id = ?", [school.publicId]);
  assert.equal((await recordArrival(pool, school.publicId, true, VISIT_DAY)).status, "refused");
  for (const id of [publicId, unpaid.publicId, school.publicId]) assert.equal(await getArrival(id), null);
  assert.deepEqual(await scanTicket(pool, getTicketUrl("0f8fad5b-d9cb-469f-a165-70867728950e"), true, VISIT_DAY), { status: "unknown" });
});

test("the scan shows what is still to pay at the farm", async () => {
  const publicId: string = await createByAdmin(pool, {
    activityId: 1, date: FRIDAY, startMinute: 600, durationMinutes: 60, party: PARTY, group: null, priceCents: 8250, isPaid: false,
    contact: { name: "Marie", email: "", phone: "0791234567", comment: "" }, allowClose: false, allowOverflow: false,
  }, NOW);
  const scan: ScanResult = await scanTicket(pool, getTicketUrl(publicId), false, VISIT_DAY);
  assert.ok(scan.status === "accepted" && scan.ticket.unpaid);
  assert.equal(scan.ticket.unpaid.amount, "82.50 CHF");
  await markPaidOnSite(pool, scan.ticket.unpaid.paymentId);
  const again: ScanResult = await scanTicket(pool, getTicketUrl(publicId), false, VISIT_DAY);
  assert.ok(again.status === "already_used" && again.ticket.unpaid === null);
});

test("a used ticket cannot be moved by the customer, and works again on a date chosen by the farm", async () => {
  const { publicId, userId } = await confirmed();
  await recordArrival(pool, publicId, true, NOW);
  await assert.rejects(moveByCustomer(pool, publicId, userId, SATURDAY, 600, NOW), { code: "move_not_allowed" });
  await moveByAdmin(pool, publicId, FRIDAY, 840, false, NOW);
  assert.deepEqual(await getArrival(publicId), NOW);
  await moveByAdmin(pool, publicId, SATURDAY, 600, false, NOW);
  assert.equal(await getArrival(publicId), null);
  await recordArrival(pool, publicId, true, NOW);
  await postponeByFarm(pool, publicId, NOW);
  assert.equal(await getArrival(publicId), null);
});

test("the ticket travels with the confirmation and the reminder, not after the arrival", async () => {
  const { publicId } = await confirmed({ date: "2027-01-20" });
  const mails: Mail[] = [];
  const send = async (mail: Mail): Promise<void> => { mails.push(mail); };
  const beforeVisit = new Date("2027-01-19T09:00:00Z");
  await recordArrival(pool, publicId, true, NOW);
  assert.equal((await sendReminders(pool, send, beforeVisit)).sent, 0);
  await cancelArrival(pool, publicId);
  assert.equal((await sendReminders(pool, send, beforeVisit)).sent, 1);
  const files = mails[0].attachments ?? [];
  assert.ok(files.some((file) => file.filename === "billet-ferme-les-biolles.pdf"));
  const image = files.find((file) => file.cid);
  assert.ok(image && mails[0].html.includes(`src="cid:${image.cid}"`));
});
