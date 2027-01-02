import type { RowDataPacket } from "mysql2/promise";
import type { Queryable } from "../booking/calendar.ts";
import type { AdultRule } from "../booking/adults.ts";
import type { Audience } from "../booking/groups.ts";
import type { Formula } from "../booking/programmes.ts";
import type { AgeCode, Rate } from "../booking/pricing.ts";
import { getFormulas, getRates, toAdultRule, toExcludedAges } from "../booking/reservations.ts";
import type { Interval } from "../booking/slots.ts";
import { formatTime } from "../format.ts";

export type ActivitySummary = {
  id: number;
  slug: string;
  title: string;
  summary: string;
  photoUrl: string | null;
  audience: Audience;
};

export type ActivityOption = {
  id: number;
  label: string;
  // True when the booking must finish as the farm closes
  endsAtClosing: boolean;
  // What the choice contains, null for no information button
  details: string | null;
  photoUrl: string | null;
};

export type Activity = ActivitySummary & {
  description: string;
  priceNote: string | null;
  rates: Rate[];
  options: ActivityOption[];
  formulas: Formula[];
  excludedAges: AgeCode[];
  // Younger children are advised against, not refused. Null for no advice.
  advisedAge: number | null;
  adultRule: AdultRule;
  // Text of the farm shown under the choice of the group
  groupNote: string | null;
};

export type AgeBand = {
  code: AgeCode;
  label: string;
  ages: string;
};

export type OpeningDay = {
  weekday: string;
  hours: string;
};

export const WEEKDAYS: string[] = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

/**
 * Convert a database row to the short form of an activity.
 *
 * Args :
 * row (RowDataPacket): row of the activities table.
 *
 * Return :
 * The activity summary (ActivitySummary)
 */
function toSummary(row: RowDataPacket): ActivitySummary {
  return { id: row.id, slug: row.slug, title: row.title, summary: row.summary, photoUrl: row.photo_url, audience: row.audience };
}

/**
 * List the activities open to booking, in display order.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 *
 * Return :
 * The activity summaries (Promise<ActivitySummary[]>)
 */
export async function listActivities(db: Queryable): Promise<ActivitySummary[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM activities WHERE is_active ORDER BY position, id");
  return rows.map(toSummary);
}

/**
 * List the programme choices of an activity, in display order.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * activityId (number): activity to read.
 *
 * Return :
 * The active choices (Promise<ActivityOption[]>)
 */
export async function listOptions(db: Queryable, activityId: number): Promise<ActivityOption[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT id, label, ends_at_closing, details, photo_url FROM activity_options WHERE activity_id = ? AND is_active ORDER BY position, id",
    [activityId],
  );
  return rows.map((row) => ({
    id: row.id, label: row.label, endsAtClosing: Boolean(row.ends_at_closing), details: row.details, photoUrl: row.photo_url,
  }));
}

/**
 * Read everything needed to display one activity.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 * slug (string): address of the activity.
 *
 * Return :
 * The activity, or null when it does not exist or is hidden (Promise<Activity | null>)
 */
export async function getActivity(db: Queryable, slug: string): Promise<Activity | null> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM activities WHERE slug = ? AND is_active", [slug]);
  const row: RowDataPacket | undefined = rows[0];
  if (!row) return null;
  return {
    ...toSummary(row),
    description: row.description,
    priceNote: row.price_note,
    rates: await getRates(db, row.id),
    options: await listOptions(db, row.id),
    formulas: await getFormulas(db, row.id),
    excludedAges: toExcludedAges(row),
    advisedAge: row.advised_age,
    adultRule: toAdultRule(row),
    groupNote: row.group_note,
  };
}

/**
 * List every age band, youngest first.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 *
 * Return :
 * The age bands (Promise<AgeBand[]>)
 */
export async function listAgeBands(db: Queryable): Promise<AgeBand[]> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT * FROM age_bands ORDER BY min_age");
  return rows.map((row) => {
    let ages: string = `${row.min_age} à ${row.max_age} ans`;
    if (row.max_age === null) ages = `dès ${row.min_age} ans`;
    // The label of the first band already gives its age
    if (row.min_age === 0) ages = "non compté";
    return { code: row.code, label: row.label, ages };
  });
}

/**
 * List the age bands that a form asks for, youngest first.
 *
 * Babies never count, so nobody has to declare them. Older reservations may still contain some.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 *
 * Return :
 * The age bands from 1 year (Promise<AgeBand[]>)
 */
export async function listCountedBands(db: Queryable): Promise<AgeBand[]> {
  return (await listAgeBands(db)).filter((band) => band.code !== "babies");
}

/**
 * Read the explanation of why adults count in the group.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 *
 * Return :
 * The text (Promise<string>)
 */
export async function getAdultsInfo(db: Queryable): Promise<string> {
  const [rows] = await db.query<RowDataPacket[]>("SELECT adults_info FROM settings WHERE id = 1");
  return rows[0]?.adults_info ?? "";
}

/**
 * Describe the open days of a week.
 *
 * Args :
 * week (Interval[][]): periods of each day, Monday first.
 *
 * Return :
 * One entry per open weekday (OpeningDay[])
 */
export function describeWeek(week: Interval[][]): OpeningDay[] {
  return week.flatMap((periods, index) => {
    if (periods.length === 0) return [];
    const hours: string = periods.map((period) => `${formatTime(period.start)} - ${formatTime(period.end)}`).join(", ");
    return [{ weekday: WEEKDAYS[index], hours }];
  });
}

/**
 * List the usual opening hours of the farm.
 *
 * Args :
 * db (Queryable): pool or transaction connection.
 *
 * Return :
 * One entry per open weekday (Promise<OpeningDay[]>)
 */
export async function listOpeningDays(db: Queryable): Promise<OpeningDay[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    "SELECT * FROM opening_hours WHERE activity_id IS NULL ORDER BY weekday, start_minute",
  );
  return describeWeek(WEEKDAYS.map((_, index) =>
    rows.filter((row) => row.weekday === index + 1).map((row) => ({ start: row.start_minute, end: row.end_minute })),
  ));
}
