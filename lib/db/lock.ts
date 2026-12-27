import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";

/**
 * Run work that must never run twice at the same time.
 *
 * Args :
 * pool (Pool): database pool.
 * name (string): name of the lock, such as "calendar".
 * work (function): work to do with the connection that owns the lock.
 *
 * Return :
 * The value returned by work, or null when another run is in progress (Promise<T | null>)
 */
export async function withLock<T>(
  pool: Pool, name: string, work: (connection: PoolConnection) => Promise<T>,
): Promise<T | null> {
  const connection: PoolConnection = await pool.getConnection();
  try {
    const [locks] = await connection.query<RowDataPacket[]>("SELECT GET_LOCK(CONCAT(DATABASE(), '.', ?), 5) AS locked", [name]);
    // The recurring task will do the work later
    if (locks[0].locked !== 1) return null;
    try {
      return await work(connection);
    } finally {
      await connection.query("SELECT RELEASE_LOCK(CONCAT(DATABASE(), '.', ?))", [name]);
    }
  } finally {
    connection.release();
  }
}
