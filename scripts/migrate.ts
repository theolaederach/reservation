import path from "node:path";
import { migrate } from "../lib/db/migrate.ts";
import { logger } from "../lib/logger.ts";

try {
  const url: string | undefined = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const applied: string[] = await migrate(url, path.join(import.meta.dirname, "../db/migrations"));
  logger.info("Migrations finished", { applied });
} catch (error) {
  logger.error("Migration failed", { error });
  process.exitCode = 1;
}
