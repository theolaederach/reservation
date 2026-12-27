import type { RowDataPacket } from "mysql2/promise";
import type { Queryable } from "./calendar.ts";
import type { Interval } from "./slots.ts";
import { isoWeekday } from "./time.ts";

export type SpecialPeriod = {
  id: number;
  dateFrom: string;
  dateTo: string;
  label: string;
  // Null when every activity is affected
  activityIds: number[] | null;
  // Periods of each day, Monday first. An empty day is closed.
  week: Interval[][];
};

/**
 * List the special hours that touch a range of dates.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * dateFrom (string): first local date as "YYYY-MM-DD".
 * dateTo (string): last local date as "YYYY-MM-DD".
 *
 * Return :
 * The periods, in date order (Promise<SpecialPeriod[]>)
 */
export async function listSpecialPeriods(db: Queryable, dateFrom: string, dateTo: string): Promise<SpecialPeriod[]> {
  const [periods] = await db.query<RowDataPacket[]>(
    "SELECT * FROM special_periods WHERE date_from <= ? AND date_to >= ? ORDER BY date_from, date_to, id",
    [dateTo, dateFrom],
  );
  if (periods.length === 0) return [];
  const ids: number[] = periods.map((period) => period.id);
  const [hours] = await db.query<RowDataPacket[]>(
    "SELECT * FROM special_period_hours WHERE period_id IN (?) ORDER BY start_minute", [ids],
  );
  const [links] = await db.query<RowDataPacket[]>("SELECT * FROM special_period_activities WHERE period_id IN (?)", [ids]);
  return periods.map((period) => ({
    id: period.id,
    dateFrom: period.date_from,
    dateTo: period.date_to,
    label: period.label ?? "",
    activityIds: period.is_farm_wide
      ? null
      : links.filter((link) => link.period_id === period.id).map((link) => link.activity_id),
    week: Array.from({ length: 7 }, (_, index) =>
      hours
        .filter((row) => row.period_id === period.id && row.weekday === index + 1)
        .map((row) => ({ start: row.start_minute, end: row.end_minute })),
    ),
  }));
}

/**
 * Count the days between the two ends of a period.
 *
 * Args :
 * period (SpecialPeriod): period to measure.
 *
 * Return :
 * The number of days, 0 for a single date (number)
 */
function lengthOf(period: SpecialPeriod): number {
  return (Date.parse(period.dateTo) - Date.parse(period.dateFrom)) / 86_400_000;
}

/**
 * Find the special hours of an activity on one date.
 *
 * When several periods match, the shortest one wins, so a single day can differ inside a season.
 * For the same length, hours set for chosen activities win, then the latest ones.
 *
 * Args :
 * periods (SpecialPeriod[]): periods to search.
 * activityId (number): activity to book.
 * date (string): local date as "YYYY-MM-DD".
 *
 * Return :
 * The opening hours of that date, or null when the usual ones apply (Interval[] | null)
 */
export function getSpecialHours(periods: SpecialPeriod[], activityId: number, date: string): Interval[] | null {
  const [winner] = periods
    .filter((period) => period.dateFrom <= date && period.dateTo >= date)
    .filter((period) => period.activityIds === null || period.activityIds.includes(activityId))
    .sort((a, b) =>
      lengthOf(a) - lengthOf(b) || Number(a.activityIds === null) - Number(b.activityIds === null) || b.id - a.id,
    );
  return winner ? winner.week[isoWeekday(date) - 1] : null;
}
