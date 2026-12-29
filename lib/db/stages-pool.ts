import type { Pool } from "mysql2/promise";
import { createPool } from "./pool.ts";

type Env = Record<string, string | undefined>;

// Its own key: the internships must never use the pool of the reservations
const shared = globalThis as typeof globalThis & { stagesPool?: Pool };

/**
 * Tell whether someone started to configure the internship database.
 *
 * Args :
 * env (object): environment variables.
 *
 * Return :
 * True when at least one variable is set, even if others are missing (boolean)
 */
export function hasStagesConfig(env: Env): boolean {
  return Boolean(env.STAGES_DB_USER || env.STAGES_DB_PASSWORD || env.STAGES_DB_NAME || env.STAGES_DB_HOST);
}

/**
 * Compose the connection URL of the internship database.
 *
 * Args :
 * env (object): environment variables.
 *
 * Return :
 * The connection URL, or an error when a variable is missing (string)
 */
export function buildStagesUrl(env: Env): string {
  const { STAGES_DB_USER: user, STAGES_DB_PASSWORD: password, STAGES_DB_NAME: name, STAGES_DB_HOST: host } = env;
  if (!user || !password || !name) throw new Error("STAGES_DB_USER, STAGES_DB_PASSWORD and STAGES_DB_NAME must be set together");
  const main: URL | null = env.DATABASE_URL ? new URL(env.DATABASE_URL) : null;
  if (!host && !main) throw new Error("STAGES_DB_HOST must be set without DATABASE_URL");
  let server: string = host || main?.hostname || "";
  if (!/:\d+$/.test(server)) server += `:${main?.port || 3306}`;
  // Special characters in a password would break the URL
  return `mysql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${server}/${encodeURIComponent(name)}`;
}

/**
 * Get the pool of the internship database, created on first use.
 *
 * Only internship pages may call it, so a failure never stops the reservations.
 *
 * Return :
 * The connection pool (Pool)
 */
export function getStagesPool(): Pool {
  shared.stagesPool ??= createPool(buildStagesUrl(process.env));
  return shared.stagesPool;
}
