import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import mysql from "mysql2/promise";
import type { Connection, RowDataPacket } from "mysql2/promise";

/**
 * Apply the SQL files that the database has not received yet, in name order.
 *
 * Args :
 * url (string): connection URL of the database.
 * directory (string): folder that contains the .sql files.
 *
 * Return :
 * The names of the applied files (Promise<string[]>)
 */
export async function migrate(url: string, directory: string): Promise<string[]> {
  const connection: Connection = await mysql.createConnection({ uri: url, multipleStatements: true, charset: "utf8mb4" });
  try {
    await connection.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(255) PRIMARY KEY, applied_at DATETIME NOT NULL)",
    );
    const [rows] = await connection.query<RowDataPacket[]>("SELECT name FROM schema_migrations");
    const done: Set<string> = new Set(rows.map((row) => row.name as string));
    const files: string[] = (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort();
    const applied: string[] = [];

    for (const name of files) {
      if (done.has(name)) continue;
      await connection.query(await readFile(path.join(directory, name), "utf8"));
      await connection.query("INSERT INTO schema_migrations VALUES (?, UTC_TIMESTAMP())", [name]);
      applied.push(name);
    }
    return applied;
  } finally {
    await connection.end();
  }
}
