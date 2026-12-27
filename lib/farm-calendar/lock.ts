import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";

/**
 * Run work on the farm's calendar, one run at a time.
 *
 * Args :
 * pool (Pool): database pool.
 * work (function): work to do with the connection that owns the lock.
 *
 * Return :
 * The value returned by work, or null when another run is in progress (Promise<T | null>)
 */
export async function withCalendarLock<T>(pool: Pool, work: (connection: PoolConnection) => Promise<T>): Promise<T | null> {
  const connection: PoolConnection = await pool.getConnection();
  try {
    // One run at a time, otherwise an old version could replace a newer one
    const [locks] = await connection.query<RowDataPacket[]>("SELECT GET_LOCK(CONCAT(DATABASE(), '.calendar'), 5) AS locked");
    // The recurring task will do the work later
    if (locks[0].locked !== 1) return null;
    try {
      return await work(connection);
    } finally {
      await connection.query("SELECT RELEASE_LOCK(CONCAT(DATABASE(), '.calendar'))");
    }
  } finally {
    connection.release();
  }
}
