import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { lockDate } from "../booking/calendar.ts";
import type { Queryable } from "../booking/calendar.ts";
import type { SpecialPeriod } from "../booking/special-periods.ts";
import { farmToday, isoWeekday, isValidDate } from "../booking/time.ts";
import { withTransaction } from "../db/pool.ts";
import { AdminError } from "./forms.ts";
import { validateWeek } from "./settings.ts";

export type CalendarEntry = {
  id: number;
  date: string;
  dateTo: string;
  startMinute: number | null;
  endMinute: number | null;
  label: string;
};

export type EntryKind = "blocks" | "closures";
export type PeriodChoice = Omit<SpecialPeriod, "id">;

/**
 * List the coming exceptions of the calendar.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * kind (EntryKind): blocked slots or closed days.
 * today (string): local date as "YYYY-MM-DD".
 *
 * Return :
 * The entries that are not over, in order (Promise<CalendarEntry[]>)
 */
export async function listEntries(db: Queryable, kind: EntryKind, today: string): Promise<CalendarEntry[]> {
  const queries: Record<EntryKind, string> = {
    blocks: "SELECT id, date, date AS date_to, start_minute, end_minute, reason AS label FROM blocks",
    closures: "SELECT id, date_from AS date, date_to, NULL AS start_minute, NULL AS end_minute, label FROM closures",
  };
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT * FROM (${queries[kind]}) AS entries WHERE date_to >= ? ORDER BY date, start_minute, id`,
    [today],
  );
  return rows.map((row) => ({
    id: row.id, date: row.date, dateTo: row.date_to, startMinute: row.start_minute, endMinute: row.end_minute,
    label: row.label ?? "",
  }));
}

/**
 * Block a period by hand.
 *
 * Args :
 * pool (Pool): database pool.
 * date (string): local date as "YYYY-MM-DD".
 * startMinute (number): start in minutes since midnight.
 * endMinute (number): end in minutes since midnight.
 * reason (string): note for the farm.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function addBlock(
  pool: Pool, date: string, startMinute: number, endMinute: number, reason: string,
): Promise<void> {
  await withTransaction(pool, async (connection) => {
    // Wait for bookings in progress on this date
    await lockDate(connection, date);
    await connection.query("INSERT INTO blocks (date, start_minute, end_minute, reason) VALUES (?, ?, ?, ?)", [
      date, startMinute, endMinute, reason || null,
    ]);
  });
}

/**
 * Close the farm for one or more days.
 *
 * Args :
 * pool (Pool): database pool.
 * dateFrom (string): first closed date.
 * dateTo (string): last closed date.
 * label (string): reason, such as a holiday.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function addClosure(pool: Pool, dateFrom: string, dateTo: string, label: string): Promise<void> {
  await pool.query("INSERT INTO closures (date_from, date_to, label) VALUES (?, ?, ?)", [dateFrom, dateTo, label]);
}

/**
 * Check special hours before they are saved.
 *
 * Args :
 * period (PeriodChoice): dates, activities and hours.
 * today (string): local date as "YYYY-MM-DD".
 *
 * Return :
 * Nothing, unusable hours throw an AdminError (void)
 */
function validatePeriod({ dateFrom, dateTo, activityIds, week }: PeriodChoice, today: string): void {
  if (!isValidDate(dateFrom) || !isValidDate(dateTo)) throw new AdminError("Indiquez le premier et le dernier jour.");
  if (dateTo < dateFrom) throw new AdminError("Le dernier jour doit suivre le premier.");
  if (dateTo < today) throw new AdminError("Cette période est déjà passée.");
  if (activityIds?.length === 0) throw new AdminError("Cochez au moins une activité.");
  validateWeek(week);
  // A period of seven days or more contains every weekday
  const lastDay: number = Math.min(6, (Date.parse(dateTo) - Date.parse(dateFrom)) / 86_400_000);
  const isOpen: boolean = Array.from({ length: lastDay + 1 }, (_, offset) => (isoWeekday(dateFrom) - 1 + offset) % 7)
    .some((index) => week[index].length > 0);
  if (!isOpen) {
    throw new AdminError("Aucune plage ne tombe sur les jours de cette période. Pour fermer, utilisez « Jours fermés ».");
  }
}

/**
 * Create or replace weekly hours that apply between two dates.
 *
 * Args :
 * pool (Pool): database pool.
 * id (number | null): period to replace, null for a new one.
 * period (PeriodChoice): dates, activities and hours.
 * now (Date): current instant.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveSpecialPeriod(
  pool: Pool, id: number | null, period: PeriodChoice, now: Date = new Date(),
): Promise<void> {
  validatePeriod(period, farmToday(now));
  const { dateFrom, dateTo, label, activityIds, week } = period;
  const values: unknown[] = [dateFrom, dateTo, label || null, activityIds === null];
  await withTransaction(pool, async (connection) => {
    let periodId: number;
    if (id === null) {
      const [inserted] = await connection.query<ResultSetHeader>(
        "INSERT INTO special_periods (date_from, date_to, label, is_farm_wide) VALUES (?)", [values],
      );
      periodId = inserted.insertId;
    } else {
      const [rows] = await connection.query<RowDataPacket[]>("SELECT id FROM special_periods WHERE id = ? FOR UPDATE", [id]);
      if (!rows[0]) throw new AdminError("Ces horaires n'existent plus. Rechargez la page.");
      await connection.query(
        "UPDATE special_periods SET date_from = ?, date_to = ?, label = ?, is_farm_wide = ? WHERE id = ?", [...values, id],
      );
      await connection.query("DELETE FROM special_period_hours WHERE period_id = ?", [id]);
      await connection.query("DELETE FROM special_period_activities WHERE period_id = ?", [id]);
      periodId = id;
    }
    await connection.query("INSERT INTO special_period_hours (period_id, weekday, start_minute, end_minute) VALUES ?", [
      week.flatMap((intervals, index) => intervals.map(({ start, end }) => [periodId, index + 1, start, end])),
    ]);
    if (activityIds !== null) {
      await connection.query("INSERT INTO special_period_activities (period_id, activity_id) VALUES ?", [
        activityIds.map((activityId) => [periodId, activityId]),
      ]);
    }
  });
}

/**
 * Remove an exception from the calendar.
 *
 * Args :
 * pool (Pool): database pool.
 * kind (string): table of the entry: blocked slots, closed days or special hours.
 * id (number): entry to remove.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function removeEntry(pool: Pool, kind: EntryKind | "special_periods", id: number): Promise<void> {
  await pool.query("DELETE FROM ?? WHERE id = ?", [kind, id]);
}

/**
 * Count the active reservations inside a period, to warn the admin.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * dateFrom (string): first date.
 * dateTo (string): last date.
 * startMinute (number): start of the period on each date.
 * endMinute (number): end of the period on each date.
 *
 * Return :
 * The number of reservations (Promise<number>)
 */
export async function countReservations(
  db: Queryable, dateFrom: string, dateTo: string, startMinute: number = 0, endMinute: number = 1440,
): Promise<number> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM reservations
     WHERE date BETWEEN ? AND ? AND status IN ('awaiting_payment', 'confirmed') AND start_minute < ? AND end_minute > ?`,
    [dateFrom, dateTo, endMinute, startMinute],
  );
  return rows[0].total;
}

export type OnlineBlock = {
  key: string;
  date: string;
  dateTo: string;
  startMinute: number | null;
  endMinute: number | null;
  label: string;
  conflicts: number;
};

/**
 * List the periods blocked by events of the online calendar.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * today (string): local date as "YYYY-MM-DD".
 *
 * Return :
 * One line per event with the number of reservations it overlaps, in order (Promise<OnlineBlock[]>)
 */
export async function listOnlineBlocks(db: Queryable, today: string): Promise<OnlineBlock[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT b.event_key, b.date, b.start_minute, b.end_minute, b.label,
       (SELECT COUNT(*) FROM reservations r
        WHERE r.date = b.date AND r.status IN ('awaiting_payment', 'confirmed')
          AND r.start_minute < COALESCE(b.end_minute, 1440) AND r.end_minute > COALESCE(b.start_minute, 0)) AS conflicts
     FROM calendar_blocks b WHERE b.date >= ? ORDER BY b.date, b.start_minute, b.id`,
    [today],
  );
  // An event of several days has one row per day
  const blocks: Map<string, OnlineBlock> = new Map();
  for (const row of rows) {
    const block: OnlineBlock | undefined = blocks.get(row.event_key);
    if (block) {
      block.dateTo = row.date;
      block.endMinute = row.end_minute;
      block.conflicts += row.conflicts;
    } else {
      blocks.set(row.event_key, {
        key: row.event_key, date: row.date, dateTo: row.date, startMinute: row.start_minute, endMinute: row.end_minute,
        label: row.label, conflicts: row.conflicts,
      });
    }
  }
  return [...blocks.values()];
}

/**
 * Read when the online calendar was last read completely.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 *
 * Return :
 * The instant, or null before the first reading (Promise<Date | null>)
 */
export async function getLastCalendarRead(db: Queryable): Promise<Date | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT calendar_read_at FROM settings WHERE id = 1");
  const text: string | null = rows[0]?.calendar_read_at ?? null;
  // The driver returns UTC text because dateStrings is enabled
  return text === null ? null : new Date(`${text.replace(" ", "T")}Z`);
}
