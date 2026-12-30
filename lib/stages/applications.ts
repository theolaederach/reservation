import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { locatePage, PAGE_SIZE } from "../admin/pages.ts";
import type { ListPage } from "../admin/pages.ts";
import { AdminError } from "../admin/forms.ts";
import { withLock } from "../db/lock.ts";
import type { Tone } from "../tone.ts";
import { farmToday } from "../booking/time.ts";
import type { StoredCv } from "./cv.ts";
import { findConflicts } from "./periods.ts";
import type { Period } from "./periods.ts";
import type { Answer, ApplicationFields } from "./validation.ts";

const MAX_PER_HOUR = 5;
const VISITOR_KEPT_HOURS = 24;

export const STATUSES = ["pending", "accepted", "rejected"] as const;
export type Status = (typeof STATUSES)[number];
export const APPLICATION_TONES: Record<Status, Tone> = { pending: "waiting", accepted: "good", rejected: "bad" };
export const APPLICATION_STATUS_LABELS: Record<Status, string> = {
  pending: "En attente", accepted: "Acceptée", rejected: "Refusée",
};

export type ApplicationLine = {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  nationality: string;
  start: string;
  end: string;
  status: Status;
  submittedAt: Date;
};

export type Application = ApplicationLine & {
  phone: string;
  address: string;
  birthDate: string;
  motherTongue: string;
  frenchLevel: string | null;
  situation: string;
  answers: Answer[];
  cvFilename: string | null;
  cvOriginalName: string | null;
  notes: string;
};

/** Refusal of a visitor who sends too many applications. */
export class TooManyApplicationsError extends Error {
  constructor() {
    super("Too many applications from this visitor");
    this.name = "TooManyApplicationsError";
  }
}

// Applications of the former site have no stored questions: these are theirs, in the order of the columns
const FORMER_QUESTIONS: [string, string][] = [
  ["q1_understanding", "Avec vos propres mots, qu'avez-vous compris du stage que vous demandez ?"],
  ["q2_difficulties", "Qu'est-ce qui pourrait être difficile pour vous dans ce stage ?"],
  ["q3_tasks", "Quelles tâches avez-vous déjà réalisées auparavant ?"],
  ["q4_expectations", "Que venez-vous chercher dans ce stage, professionnellement et personnellement ?"],
  ["q5_days_off", "Quelles dates ou quels jours de congé souhaitez-vous poser ?"],
  ["q6_why_us", "Pourquoi la Ferme Les Biolles plutôt qu'un autre stage ?"],
];

// The connection reads TIMESTAMP columns in the time zone of the server, so ask for an exact instant instead
const LINE_COLUMNS =
  "id, first_name, last_name, email, nationality, start_date, end_date, status, UNIX_TIMESTAMP(submitted_at) AS submitted";

/**
 * Convert a database row to a line of the list.
 *
 * Args :
 * row (RowDataPacket): row with LINE_COLUMNS.
 *
 * Return :
 * The line (ApplicationLine)
 */
function toLine(row: RowDataPacket): ApplicationLine {
  return {
    id: row.id, firstName: row.first_name, lastName: row.last_name, email: row.email, nationality: row.nationality,
    start: row.start_date, end: row.end_date, status: row.status, submittedAt: new Date(Number(row.submitted) * 1000),
  };
}

/**
 * Save an application whose fields were already checked.
 *
 * Args :
 * pool (Pool): pool of the internship database.
 * fields (ApplicationFields): valid values.
 * cv (StoredCv | null): stored CV.
 * visitorHash (string | null): keyed hash of the visitor, null when unknown.
 *
 * Return :
 * The identifier, or a TooManyApplicationsError (Promise<number>)
 */
export async function createApplication(
  pool: Pool, fields: ApplicationFields, cv: StoredCv | null, visitorHash: string | null,
): Promise<number> {
  const insert = async (db: Pool | PoolConnection): Promise<number> => {
    const [result] = await db.query<ResultSetHeader>("INSERT INTO applications SET ?", {
      first_name: fields.firstName, last_name: fields.lastName, email: fields.email, phone: fields.phone,
      address: fields.address, birth_date: fields.birthDate, nationality: fields.nationality,
      mother_tongue: fields.motherTongue, french_level: fields.frenchLevel || null, current_situation: fields.situation,
      answers: JSON.stringify(fields.answers),
      // Columns of the former site, which must have a value
      ...Object.fromEntries(FORMER_QUESTIONS.map(([column]) => [column, ""])),
      engage_physical: fields.physical, engage_rules: fields.rules, engage_not_tourist: fields.notTourist,
      start_date: fields.startDate, end_date: fields.endDate,
      cv_filename: cv?.filename ?? null, cv_original_name: cv?.originalName ?? null,
      gdpr_consent: fields.consent, visitor_hash: visitorHash,
    });
    return result.insertId;
  };
  // Everyone would share the limit of an unknown address
  if (!visitorHash) return insert(pool);

  // MySQL refuses lock names over 64 characters, and the hash alone has 64
  const id: number | null = await withLock(pool, `stages.${visitorHash.slice(0, 16)}`, async (connection) => {
    const [rows] = await connection.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM applications WHERE visitor_hash = ? AND submitted_at > NOW() - INTERVAL 1 HOUR", [visitorHash],
    );
    if (rows[0].total >= MAX_PER_HOUR) throw new TooManyApplicationsError();
    return insert(connection);
  });
  // The same visitor is sending many applications at once
  if (id === null) throw new TooManyApplicationsError();
  return id;
}

/**
 * List the applications: waiting first, then accepted, then refused, newest first.
 *
 * Args :
 * pool (Pool): pool of the internship database.
 * status (Status | null): only this status, null for all.
 * wantedPage (number): page to show, the first one is 1.
 *
 * Return :
 * One page of applications (Promise<ListPage<ApplicationLine>>)
 */
export async function listApplications(
  pool: Pool, status: Status | null = null, wantedPage: number = 1,
): Promise<ListPage<ApplicationLine>> {
  const counts: Record<Status, number> = await countApplications(pool);
  const total: number = status ? counts[status] : counts.pending + counts.accepted + counts.rejected;
  const { page, pageCount, offset } = locatePage(total, wantedPage);
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${LINE_COLUMNS} FROM applications ${status ? "WHERE status = ?" : ""}
     ORDER BY FIELD(status, 'pending', 'accepted', 'rejected'), submitted_at DESC, id DESC LIMIT ? OFFSET ?`,
    [...(status ? [status] : []), PAGE_SIZE, offset],
  );
  return { lines: rows.map(toLine), total, page, pageCount };
}

/**
 * Count the applications of each status.
 *
 * Args :
 * pool (Pool): pool of the internship database.
 *
 * Return :
 * The totals (Promise<Record<Status, number>>)
 */
export async function countApplications(pool: Pool): Promise<Record<Status, number>> {
  const [rows] = await pool.query<RowDataPacket[]>("SELECT status, COUNT(*) AS total FROM applications GROUP BY status");
  const counts: Record<Status, number> = { pending: 0, accepted: 0, rejected: 0 };
  for (const row of rows) counts[row.status as Status] = Number(row.total);
  return counts;
}

/**
 * Read a whole application.
 *
 * Args :
 * db (Pool | PoolConnection): pool or connection of the internship database.
 * id (number): identifier.
 *
 * Return :
 * The application, or null when it does not exist (Promise<Application | null>)
 */
export async function getApplication(db: Pool | PoolConnection, id: number): Promise<Application | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${LINE_COLUMNS}, phone, address, birth_date, mother_tongue, french_level, current_situation, answers,
       ${FORMER_QUESTIONS.map(([column]) => column).join(", ")}, cv_filename, cv_original_name, admin_notes
     FROM applications WHERE id = ?`,
    [id],
  );
  const row: RowDataPacket | undefined = rows[0];
  if (!row) return null;
  return {
    ...toLine(row), phone: row.phone, address: row.address, birthDate: row.birth_date, motherTongue: row.mother_tongue,
    frenchLevel: row.french_level, situation: row.current_situation,
    answers: row.answers === null
      ? FORMER_QUESTIONS.map(([column, question]) => ({ question, answer: row[column] }))
      : JSON.parse(row.answers),
    cvFilename: row.cv_filename, cvOriginalName: row.cv_original_name, notes: row.admin_notes ?? "",
  };
}

/**
 * Change the status of an application. No email leaves from here.
 *
 * Args :
 * pool (Pool): pool of the internship database.
 * id (number): identifier.
 * status (Status): new status.
 * isConflictAccepted (boolean): true to accept despite overlapping periods.
 *
 * Return :
 * The periods that prevented the change, empty when it is done (Promise<Period[]>)
 */
export async function setApplicationStatus(
  pool: Pool, id: number, status: Status, isConflictAccepted: boolean = false,
): Promise<Period[]> {
  // One change at a time, so two overlapping internships cannot both miss the warning
  const conflicts: Period[] | null = await withLock(pool, "stages.status", async (connection) => {
    const application: Application | null = await getApplication(connection, id);
    if (!application) throw new AdminError("Cette candidature n'existe plus.");
    if (status === "accepted" && !isConflictAccepted) {
      const found: Period[] = await findConflicts(connection, application);
      if (found.length > 0) return found;
    }
    // Refusing twice keeps the first date, any other status erases it
    await connection.query(
      "UPDATE applications SET status = ?, rejected_on = IF(? = 'rejected', COALESCE(rejected_on, ?), NULL) WHERE id = ?",
      [status, status, farmToday(new Date()), id],
    );
    return [];
  });
  if (conflicts === null) throw new AdminError("Un autre changement est en cours. Réessayez dans un instant.");
  return conflicts;
}

/**
 * Save the private notes of the farm.
 *
 * Args :
 * pool (Pool): pool of the internship database.
 * id (number): identifier.
 * notes (string): text, empty to erase.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function saveNotes(pool: Pool, id: number, notes: string): Promise<void> {
  await pool.query("UPDATE applications SET admin_notes = ? WHERE id = ?", [notes || null, id]);
}

/**
 * Erase the visitor hashes that the limit does not need anymore.
 *
 * Args :
 * pool (Pool): pool of the internship database.
 *
 * Return :
 * Nothing (Promise<void>)
 */
export async function forgetCandidateVisitors(pool: Pool): Promise<void> {
  // Setting updated_at to itself stops its automatic update
  await pool.query(
    `UPDATE applications SET visitor_hash = NULL, updated_at = updated_at
     WHERE visitor_hash IS NOT NULL AND submitted_at < NOW() - INTERVAL ${VISITOR_KEPT_HOURS} HOUR`,
  );
}
