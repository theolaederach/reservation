import mysql from "mysql2/promise";
import type { Pool, PoolConnection } from "mysql2/promise";

// Kept on the global object, so hot reloading in development reuses the same pool
const shared = globalThis as typeof globalThis & { reservationPool?: Pool };

/**
 * Create a MariaDB connection pool.
 *
 * Args :
 * url (string): connection URL of the database.
 *
 * Return :
 * The connection pool (Pool)
 */
export function createPool(url: string): Pool {
  // Dates stay "YYYY-MM-DD" strings and Date parameters are sent in UTC
  return mysql.createPool({ uri: url, connectionLimit: 10, dateStrings: true, timezone: "Z", charset: "utf8mb4" });
}

/**
 * Get the pool shared by the whole application, created on first use.
 *
 * Return :
 * The connection pool (Pool)
 */
export function getPool(): Pool {
  if (!shared.reservationPool) {
    const url: string | undefined = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    shared.reservationPool = createPool(url);
  }
  return shared.reservationPool;
}

/**
 * Run work inside a transaction. Any error rolls everything back.
 *
 * Args :
 * pool (Pool): pool that provides the connection.
 * work (function): queries to run with the connection.
 *
 * Return :
 * The value returned by work (Promise<T>)
 */
export async function withTransaction<T>(pool: Pool, work: (connection: PoolConnection) => Promise<T>): Promise<T> {
  const connection: PoolConnection = await pool.getConnection();
  try {
    // Read committed data, so rows saved while waiting for a lock are visible
    await connection.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await connection.beginTransaction();
    const result: T = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
