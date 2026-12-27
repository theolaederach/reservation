import { refresh } from "next/cache";
import { requireAdmin } from "../admin-session";
import { logger } from "../logger";
import { AdminError } from "./forms";
import type { ActionResult } from "./forms";

/**
 * Check the admin, run a change, then describe its result.
 *
 * Args :
 * work (function): change to run, which returns the success message.
 *
 * Return :
 * The result to display (Promise<ActionResult>)
 */
export async function runAction(work: () => Promise<string>): Promise<ActionResult> {
  await requireAdmin();
  try {
    const message: string = await work();
    refresh();
    return { isOk: true, message };
  } catch (error) {
    if (error instanceof AdminError) return { isOk: false, message: error.message };
    logger.error("Admin change failed", { error });
    return { isOk: false, message: "Une erreur est survenue. Rechargez la page pour vérifier l'état actuel." };
  }
}
