import path from "node:path";
import { findMissingBuildFiles } from "../lib/build-check.ts";
import { logger } from "../lib/logger.ts";

const missing: string[] = findMissingBuildFiles(path.join(import.meta.dirname, "../.next"));
if (missing.length > 0) {
  logger.error("The build is incomplete: delete .next, then build again", { missing });
  process.exitCode = 1;
} else {
  logger.info("The build is complete");
}
