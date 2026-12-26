import assert from "node:assert/strict";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import mysql from "mysql2/promise";
import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getAvailability, getAvailableStarts } from "../lib/booking/calendar.ts";
import { getQuotes } from "../lib/booking/pricing.ts";
import type { Party } from "../lib/booking/pricing.ts";
import { createHold, getActiveHold, getRates, lockForPayment, moveByCustomer, releaseHold, settlePayment } from "../lib/booking/reservations.ts";
import type { Hold, HoldRequest } from "../lib/booking/reservations.ts";
import { datesOfMonth } from "../lib/booking/time.ts";
import { migrate } from "../lib/db/migrate.ts";
import { createPool } from "../lib/db/pool.ts";

const url: string = process.env.TEST_DATABASE_URL ?? "";
const databaseName: string = url ? new URL(url).pathname.slice(1) : "";
// These tests erase the database, so refuse any other name
if (!databaseName.endsWith("_test")) throw new Error("TEST_DATABASE_URL must name a database ending in _test");

const NOW = new Date("2027-01-11T09:00:00Z");
const FRIDAY = "2027-01-15";
const SATURDAY = "2027-01-16";
const PARTY: Party = { babies: 0, children: 2, teens: 0, adults: 2, seniors: 0 };
const TOKEN = "a".repeat(64);
let pool: Pool;

const minutesLater = (minutes: number): Date => new Date(NOW.getTime() + minutes * 60_000);
const request = (changes: Partial<HoldRequest> = {}): HoldRequest => ({
  slug: "visite", date: FRIDAY, startMinute: 600, durationMinutes: 60, party: PARTY, optionIds: [], holderToken: TOKEN, ...changes,
});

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
  const hold: Hold = await createHold(pool, request(changes), NOW);
  await lockForPayment(pool, hold.publicId, changes.holderToken ?? TOKEN, NOW);
  await settlePayment(pool, hold.publicId, true);
  const [user] = await pool.query<ResultSetHeader>("INSERT INTO users (email) VALUES (?)", [`${hold.publicId}@example.com`]);
  await pool.query("UPDATE reservations SET user_id = ? WHERE public_id = ?", [user.insertId, hold.publicId]);
  return { publicId: hold.publicId, userId: user.insertId };
}

before(async () => {
  const admin = await mysql.createConnection({ uri: url });
  await admin.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);
  await admin.query(`CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4`);
  await admin.end();
  const directory: string = path.join(import.meta.dirname, "../db/migrations");
  assert.equal((await migrate(url, directory)).length, 3);
  assert.deepEqual(await migrate(url, directory), []);
  pool = createPool(url);
});

beforeEach(async () => {
  for (const table of ["reservations", "users", "blocks", "closures", "special_hours"]) {
    await pool.query(`DELETE FROM ${table}`);
  }
  await pool.query("DELETE FROM opening_hours WHERE activity_id IS NOT NULL");
});

after(async () => pool?.end());

test("starting prices match the agreed ones", async () => {
  const price = async (id: number, minutes: number, party: Partial<Party>): Promise<number | undefined> =>
    getQuotes(await getRates(pool, id), { babies: 0, children: 0, teens: 0, adults: 0, seniors: 0, ...party })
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
  const hold: Hold = await createHold(pool, request(), NOW);
  await assert.rejects(lockForPayment(pool, hold.publicId, TOKEN, minutesLater(15)), { code: "hold_expired" });
  await createHold(pool, request({ holderToken: "b".repeat(64) }), minutesLater(15));
});

test("another browser cannot pay for a hold", async () => {
  const hold: Hold = await createHold(pool, request(), NOW);
  await assert.rejects(lockForPayment(pool, hold.publicId, "b".repeat(64), NOW), { code: "hold_expired" });
});

test("a new choice replaces the previous hold", async () => {
  await createHold(pool, request(), NOW);
  await createHold(pool, request({ startMinute: 660 }), NOW);
  const [rows] = await pool.query<RowDataPacket[]>("SELECT start_minute FROM reservations WHERE status = 'hold'");
  assert.deepEqual(rows.map((row) => row.start_minute), [660]);
});

test("a pending payment keeps the slot after 15 minutes, a failed one frees it", async () => {
  const hold: Hold = await createHold(pool, request(), NOW);
  await lockForPayment(pool, hold.publicId, TOKEN, minutesLater(14));
  const other: HoldRequest = request({ holderToken: "b".repeat(64) });
  await assert.rejects(createHold(pool, other, minutesLater(40)), { code: "slot_unavailable" });
  assert.equal(await settlePayment(pool, hold.publicId, false), true);
  assert.equal(await settlePayment(pool, hold.publicId, true), false);
  await createHold(pool, other, minutesLater(40));
});

test("bookings need 24 hours of notice", async () => {
  const dayBefore = new Date("2027-01-14T09:30:00Z");
  // 10:00 local is 09:00 UTC, less than 24 hours away
  assert.deepEqual(await getAvailableStarts(pool, 1, FRIDAY, 60, dayBefore), [660, 810, 900, 930, 960, 1050]);
});

test("blocks, closures, special hours and activity hours apply", async () => {
  await pool.query("INSERT INTO blocks (date, start_minute, end_minute) VALUES (?, 600, 720)", [FRIDAY]);
  assert.deepEqual(await getAvailableStarts(pool, 1, FRIDAY, 240, NOW), [810, 870]);
  await pool.query("INSERT INTO special_hours (date, start_minute, end_minute) VALUES (?, 540, 600)", [SATURDAY]);
  assert.deepEqual(await getAvailableStarts(pool, 1, SATURDAY, 60, NOW), [540]);
  await pool.query("INSERT INTO closures (date_from, date_to, label) VALUES (?, ?, 'Vacances')", [FRIDAY, SATURDAY]);
  assert.deepEqual(await getAvailableStarts(pool, 1, SATURDAY, 60, NOW), []);
  await pool.query("INSERT INTO opening_hours (activity_id, weekday, start_minute, end_minute) VALUES (4, 1, 600, 660)");
  assert.deepEqual(await getAvailableStarts(pool, 4, "2027-01-18", 60, NOW), [600]);
  assert.deepEqual(await getAvailableStarts(pool, 4, "2027-01-20", 60, NOW), []);
  assert.deepEqual(await getAvailableStarts(pool, 1, "2027-01-18", 60, NOW), []);
});

test("a customer moves a reservation once, and only their own", async () => {
  const { publicId, userId } = await confirmed();
  await assert.rejects(moveByCustomer(pool, publicId, userId + 1, SATURDAY, 600, NOW), { code: "reservation_not_found" });
  await moveByCustomer(pool, publicId, userId, SATURDAY, 600, NOW);
  await assert.rejects(moveByCustomer(pool, publicId, userId, FRIDAY, 600, NOW), { code: "move_not_allowed" });
});

test("a customer cannot move less than 24 hours before", async () => {
  const { publicId, userId } = await confirmed();
  const late = new Date("2027-01-14T09:01:00Z");
  await assert.rejects(moveByCustomer(pool, publicId, userId, "2027-01-20", 600, late), { code: "move_not_allowed" });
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

test("a birthday needs a programme that belongs to it", async () => {
  const birthday = (optionIds: number[]): HoldRequest =>
    request({ slug: "anniversaire", startMinute: 810, durationMinutes: 180, optionIds });
  await assert.rejects(createHold(pool, birthday([]), NOW), { code: "invalid_request" });
  await assert.rejects(createHold(pool, birthday([999]), NOW), { code: "invalid_request" });
  await assert.rejects(createHold(pool, request({ optionIds: [1] }), NOW), { code: "invalid_request" });
  await createHold(pool, birthday([3, 1, 3]), NOW);
  const hold = await getActiveHold(pool, TOKEN, NOW);
  assert.deepEqual(hold?.options, ["Programme standard : poneys et animaux", "Balade avec les alpagas"]);
  assert.equal(hold?.expiresAt.getTime(), minutesLater(15).getTime());
});

test("a hold is visible to its browser until it is released or expires", async () => {
  await createHold(pool, request(), NOW);
  assert.equal((await getActiveHold(pool, TOKEN, NOW))?.slug, "visite");
  assert.equal(await getActiveHold(pool, "b".repeat(64), NOW), null);
  assert.equal(await getActiveHold(pool, TOKEN, minutesLater(15)), null);
  await releaseHold(pool, TOKEN);
  assert.equal(await getActiveHold(pool, TOKEN, NOW), null);
});
