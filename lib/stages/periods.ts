import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { AdminError } from "../admin/forms.ts";
import { isValidDate } from "../booking/time.ts";
import { isOverlapping } from "./validation.ts";
import type { DatedPeriod } from "./validation.ts";

type Queryable = Pool | PoolConnection;

export const DEFAULT_COLOR = "#f59e0b";
const INTERNSHIP_COLOR = "#526929";

/** Period shown to everyone: it never contains the name of a candidate. */
export type PublicPeriod = DatedPeriod & { label: string; color: string };
/** Period shown to the admin only. */
export type Period = PublicPeriod & { kind: "internship" | "blocked"; id: number };

/**
 * List the accepted internships and the blocked periods that are not over, earliest first.
 *
 * Args :
 * db (Queryable): pool or connection of the internship database.
 * from (string): date as "YYYY-MM-DD". Periods that end before are left out.
 *
 * Return :
 * The periods, with the names of the candidates (Promise<Period[]>)
 */
export async function listPeriods(db: Queryable, from: string): Promise<Period[]> {
  const [internships] = await db.query<RowDataPacket[]>(
    "SELECT id, first_name, last_name, start_date, end_date FROM applications WHERE status = 'accepted' AND end_date >= ?", [from],
  );
  const [blocked] = await db.query<RowDataPacket[]>(
    "SELECT id, label, start_date, end_date, color FROM blocked_periods WHERE end_date >= ?", [from],
  );
  return [
    ...internships.map((row): Period => ({
      kind: "internship", id: row.id, label: `Stage de ${row.first_name} ${row.last_name}`,
      start: row.start_date, end: row.end_date, color: INTERNSHIP_COLOR,
    })),
    ...blocked.map((row): Period => ({
      kind: "blocked", id: row.id, label: row.label, start: row.start_date, end: row.end_date, color: row.color,
    })),
  ].sort((a, b) => a.start.localeCompare(b.start));
}

/**
 * List the unavailable periods for the public, without any name.
 *
 * Args :
 * db (Queryable): pool or connection of the internship database.
 * today (string): current date at the farm.
 *
 * Return :
 * The periods that are not over (Promise<PublicPeriod[]>)
 */
export async function listPublicPeriods(db: Queryable, today: string): Promise<PublicPeriod[]> {
  return (await listPeriods(db, today)).map(({ kind, label, start, end, color }) => ({
    label: kind === "internship" ? "Période réservée" : label, start, end, color,
  }));
}

/**
 * Find the periods that overlap an application, except the application itself.
 *
 * Args :
 * db (Queryable): pool or connection of the internship database.
 * application (object): identifier and dates of the application.
 *
 * Return :
 * The overlapping periods (Promise<Period[]>)
 */
export async function findConflicts(db: Queryable, application: DatedPeriod & { id: number }): Promise<Period[]> {
  return (await listPeriods(db, application.start)).filter(
    (period) => isOverlapping(period, application) && !(period.kind === "internship" && period.id === application.id),
  );
}

/**
 * Block a period.
 *
 * Args :
 * db (Queryable): pool or connection of the internship database.
 * period (PublicPeriod): label, dates and colour.
 *
 * Return :
 * Nothing, or an AdminError when a value is not valid (Promise<void>)
 */
export async function addBlockedPeriod(db: Queryable, { label, start, end, color }: PublicPeriod): Promise<void> {
  if (!isValidDate(start) || !isValidDate(end)) throw new AdminError("Indiquez la date de début et la date de fin.");
  if (end < start) throw new AdminError("La date de fin doit suivre la date de début.");
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new AdminError("La couleur n'est pas valable.");
  await db.query("INSERT INTO blocked_periods (label, start_date, end_date, color) VALUES (?, ?, ?, ?)", [label, start, end, color]);
}

/**
 * Delete a blocked period.
 *
 * Args :
 * db (Queryable): pool or connection of the internship database.
 * id (number): identifier of the period.
 *
 * Return :
 * Nothing, or an AdminError when it does not exist (Promise<void>)
 */
export async function deleteBlockedPeriod(db: Queryable, id: number): Promise<void> {
  const [result] = await db.query<ResultSetHeader>("DELETE FROM blocked_periods WHERE id = ?", [id]);
  if (result.affectedRows === 0) throw new AdminError("Cette période n'existe plus.");
}
