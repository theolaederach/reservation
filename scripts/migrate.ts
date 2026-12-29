import path from "node:path";
import { migrate } from "../lib/db/migrate.ts";
import { buildStagesUrl, hasStagesConfig } from "../lib/db/stages-pool.ts";
import { logger } from "../lib/logger.ts";

try {
  const url: string | undefined = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const applied: string[] = await migrate(url, path.join(import.meta.dirname, "../db/migrations"));
  logger.info("Migrations finished", { applied });
  if (hasStagesConfig(process.env)) {
    const appliedStages: string[] = await migrate(
      buildStagesUrl(process.env), path.join(import.meta.dirname, "../db/stages-migrations"),
    );
    logger.info("Internship migrations finished", { applied: appliedStages });
  } else {
    logger.info("No STAGES_DB_ variable is set, internship migrations skipped");
  }
} catch (error) {
  logger.error("Migration failed", { error });
  process.exitCode = 1;
}
