import type { Pool, RowDataPacket } from "mysql2/promise";
import { withLock } from "../db/lock.ts";
import { logger } from "../logger.ts";
import { deleteCv, getCvDirectory } from "./cv.ts";

// Months before an application is erased. The privacy policy shows these values
export const REJECTED_KEPT_MONTHS = 6;
export const PENDING_KEPT_MONTHS = 6;
export const ACCEPTED_KEPT_MONTHS = 12;

export type Erasure = { deleted: number; failed: number };

/**
 * Erase one CV. A file that is already missing does not block the erasure of its application.
 *
 * Args :
 * id (number): application that owns the CV.
 * filename (string): name of the file.
 * env (object): environment variables, with the folder of the CVs.
 *
 * Return :
 * Nothing, or an error when the file is still there (Promise<void>)
 */
async function eraseCv(id: number, filename: string, env: Record<string, string | undefined>): Promise<void> {
  try {
    await deleteCv(getCvDirectory(env), filename);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    logger.warn("The CV of an expired application was already missing", { id });
  }
}

/**
 * Erase for good the applications kept long enough, with their CVs.
 *
 * Args :
 * pool (Pool): pool of the internship database.
 * today (string): date at the farm as "YYYY-MM-DD".
 * env (object): environment variables, with the folder of the CVs.
 *
 * Return :
 * How many applications were erased, and how many must be tried again (Promise<Erasure>)
 */
export async function deleteExpiredApplications(
  pool: Pool, today: string, env: Record<string, string | undefined>,
): Promise<Erasure> {
  // Same lock as the changes of status, so an application cannot be accepted while it is erased
  const erasure: Erasure | null = await withLock(pool, "stages.status", async (connection) => {
    const [rows] = await connection.query<RowDataPacket[]>(
      `SELECT id, cv_filename FROM applications
       WHERE (status = 'rejected' AND rejected_on < ? - INTERVAL ${REJECTED_KEPT_MONTHS} MONTH)
          OR (status = 'pending' AND end_date < ? - INTERVAL ${PENDING_KEPT_MONTHS} MONTH)
          OR (status = 'accepted' AND end_date < ? - INTERVAL ${ACCEPTED_KEPT_MONTHS} MONTH)`,
      [today, today, today],
    );
    const result: Erasure = { deleted: 0, failed: 0 };
    for (const row of rows) {
      try {
        // The file goes first: if it fails, the row stays and the next run tries again
        if (row.cv_filename) await eraseCv(row.id, row.cv_filename, env);
        await connection.query("DELETE FROM applications WHERE id = ?", [row.id]);
        result.deleted += 1;
      } catch (error) {
        logger.error("Expired application could not be erased", { id: row.id, error });
        result.failed += 1;
      }
    }
    return result;
  });
  // Someone is changing a status: the next run does the work
  return erasure ?? { deleted: 0, failed: 0 };
}
